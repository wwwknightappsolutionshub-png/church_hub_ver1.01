import { Injectable, Logger } from '@nestjs/common';
import { sanitizeUkPostcode, type CellMapPinDto, type MapRevisionDto } from '@church-hub/shared-types';
import { mapRevisionDigest } from '../../common/maps/map-revision-hash.util';
import { buildMapPreviewSvg } from '../../common/maps/map-preview-svg.util';
import { GeoService } from '../geo/geo.service';
import { PrismaService } from '../../prisma/prisma.module';
import { RedisCacheService } from '../../common/cache/redis-cache.service';
import { MinistryCellsAccessService } from './ministry-cells-access.service';
import { cellBranchWhereForContext } from './cell-hub-scope.util';
import type { AuthUser } from '../auth/current-user.decorator';

type GeocodeCacheEntry = { lat: number; lng: number } | null;
type GeocodeSharedEntry = { lat: number; lng: number } | { miss: true };

const MAX_BRANCHES_TO_GEOCODE = 250;
const MAX_GEOCODE_CACHE_ENTRIES = 2_000;
import {
  GEOCODE_SHARED_TTL_SEC,
  geocodeBudgetKey,
  geocodeSharedCacheKey,
  GEOCODE_BUDGET_WINDOW_SEC,
  MAX_GEOCODE_LOOKUPS_PER_CHURCH_PER_HOUR,
} from './cell-geocode-budget.util';

@Injectable()
export class MinistryCellsMapService {
  private readonly logger = new Logger(MinistryCellsMapService.name);
  private readonly geocodeCache = new Map<string, GeocodeCacheEntry>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MinistryCellsAccessService,
    private readonly geo: GeoService,
    private readonly cache: RedisCacheService,
  ) {}

  async getCellMapPins(user: AuthUser, churchId: string) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    const where = cellBranchWhereForContext(churchId, ctx);

    const branches = await this.prisma.cellBranch.findMany({
      where: { ...where, postcode: { not: null } },
      take: MAX_BRANCHES_TO_GEOCODE,
      select: {
        id: true,
        name: true,
        location: true,
        postcode: true,
        province: { select: { name: true } },
        leader: { select: { firstName: true, lastName: true } },
        _count: { select: { members: true } },
      },
      orderBy: { name: 'asc' },
    });

    const pins: CellMapPinDto[] = [];
    let skipped = 0;

    for (const b of branches) {
      const raw = b.postcode?.trim();
      if (!raw) {
        skipped++;
        continue;
      }
      const geo = await this.geocodePostcode(churchId, raw);
      if (!geo) {
        skipped++;
        continue;
      }
      const leader = b.leader
        ? `${b.leader.firstName} ${b.leader.lastName}`.trim()
        : null;
      pins.push({
        id: b.id,
        name: b.name,
        location: b.location,
        postcode: sanitizeUkPostcode(raw),
        provinceName: b.province?.name ?? null,
        memberCount: b._count.members,
        leaderName: leader || null,
        lat: geo.lat,
        lng: geo.lng,
      });
    }

    return { pins, skipped };
  }

  async getCellMapRevision(user: AuthUser, churchId: string): Promise<MapRevisionDto> {
    const ctx = await this.access.assertCanAccess(user, churchId);
    const where = cellBranchWhereForContext(churchId, ctx);

    const branches = await this.prisma.cellBranch.findMany({
      where: { ...where, postcode: { not: null } },
      select: { id: true, postcode: true, updatedAt: true },
      take: MAX_BRANCHES_TO_GEOCODE,
    });

    const withPostcode = branches.filter((b) => b.postcode?.trim());
    const revision = mapRevisionDigest(
      withPostcode.map(
        (b) => `${b.id}:${sanitizeUkPostcode(b.postcode!.trim()).toLowerCase()}:${b.updatedAt.toISOString()}`,
      ),
    );

    const totalWithField = await this.prisma.cellBranch.count({
      where: { ...where, postcode: { not: null } },
    });

    return {
      revision,
      pinCount: withPostcode.length,
      skipped: Math.max(0, totalWithField - withPostcode.length),
    };
  }

  async getCellMapPreviewSvg(user: AuthUser, churchId: string): Promise<{ revision: string; svg: string }> {
    const { revision } = await this.getCellMapRevision(user, churchId);
    const cacheKey = `map-preview:cell:${churchId}:${revision}`;
    const cached = await this.cache.get<string>(cacheKey);
    if (cached) {
      return { revision, svg: cached };
    }
    const { pins } = await this.getCellMapPins(user, churchId);
    const svg = buildMapPreviewSvg(pins);
    await this.cache.set(cacheKey, svg, 7 * 24 * 60 * 60);
    return { revision, svg };
  }

  private rememberLocalGeocode(key: string, entry: GeocodeCacheEntry) {
    if (this.geocodeCache.size >= MAX_GEOCODE_CACHE_ENTRIES) {
      const first = this.geocodeCache.keys().next().value as string | undefined;
      if (first) this.geocodeCache.delete(first);
    }
    this.geocodeCache.set(key, entry);
  }

  private async consumeGeocodeBudget(churchId: string): Promise<boolean> {
    const budgetKey = geocodeBudgetKey(churchId);
    const current = await this.cache.get<number>(budgetKey);
    const next = (current ?? 0) + 1;
    if (next > MAX_GEOCODE_LOOKUPS_PER_CHURCH_PER_HOUR) {
      return false;
    }
    await this.cache.set(budgetKey, next, GEOCODE_BUDGET_WINDOW_SEC);
    return true;
  }

  private async geocodePostcode(
    churchId: string,
    raw: string,
  ): Promise<{ lat: number; lng: number } | null> {
    const key = sanitizeUkPostcode(raw).toLowerCase();
    if (this.geocodeCache.has(key)) {
      return this.geocodeCache.get(key) ?? null;
    }

    const sharedKey = geocodeSharedCacheKey(key);
    const shared = await this.cache.get<GeocodeSharedEntry>(sharedKey);
    if (shared) {
      if ('miss' in shared) {
        this.rememberLocalGeocode(key, null);
        return null;
      }
      const entry = { lat: shared.lat, lng: shared.lng };
      this.rememberLocalGeocode(key, entry);
      return entry;
    }

    if (!(await this.consumeGeocodeBudget(churchId))) {
      this.logger.warn(`Cell map geocode budget exceeded for church ${churchId}`);
      return null;
    }

    try {
      const result = await this.geo.lookupPostcode(raw);
      const entry = { lat: result.latitude, lng: result.longitude };
      this.rememberLocalGeocode(key, entry);
      await this.cache.set(sharedKey, entry, GEOCODE_SHARED_TTL_SEC);
      return entry;
    } catch (err) {
      this.logger.debug(
        `Cell map geocode skip for "${key}": ${err instanceof Error ? err.message : err}`,
      );
      this.rememberLocalGeocode(key, null);
      await this.cache.set(sharedKey, { miss: true }, GEOCODE_SHARED_TTL_SEC);
      return null;
    }
  }
}