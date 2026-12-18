import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  normalizeUkPostcodeKey,
  sanitizeUkPostcode,
  UK_POSTCODE_REGEX,
  type CellBranchSuggestionsResponse,
  parseMinistryCellsOrgFromSettings,
  levelKeyFromPrisma,
} from '@church-hub/shared-types';
import { rankOrgZoneSuggestions, type OrgUnitAnchorRow } from './cell-org-suggest.util';
import { PrismaService } from '../../prisma/prisma.module';
import { GeoService } from '../geo/geo.service';
import { RedisCacheService } from '../../common/cache/redis-cache.service';
import { MinistryCellsAccessService } from './ministry-cells-access.service';
import { MembershipAccessService } from '../membership/membership-access.service';
import { ModuleAccessService } from '../access/module-access.service';
import type { AuthUser } from '../auth/current-user.decorator';
import { rankCellBranchSuggestions, type BranchRow } from './cell-suggest.util';

import {
  GEOCODE_SHARED_TTL_SEC,
  geocodeBudgetKey,
  geocodeSharedCacheKey,
  MAX_GEOCODE_LOOKUPS_PER_CHURCH_PER_HOUR,
  MAX_SUGGEST_GEOCODE_MISSES_PER_REQUEST,
  GEOCODE_BUDGET_WINDOW_SEC,
} from './cell-geocode-budget.util';

const MAX_BRANCHES = 400;

@Injectable()
export class MinistryCellsSuggestService {
  private readonly logger = new Logger(MinistryCellsSuggestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly geo: GeoService,
    private readonly cache: RedisCacheService,
    private readonly access: MinistryCellsAccessService,
    private readonly membershipAccess: MembershipAccessService,
    private readonly moduleAccess: ModuleAccessService,
  ) {}

  async assertCanUseSuggestions(user: AuthUser, churchId: string): Promise<void> {
    await this.access.assertModuleEnabled(churchId);
    if (!user.churchId || user.churchId !== churchId) {
      throw new ForbiddenException('Workspace mismatch');
    }
    if (this.access.isChurchLeadership(user)) return;
    const cells = await this.access.resolveRole(user, churchId);
    if (cells.role !== 'none') return;
    if (await this.membershipAccess.canManageMembers(user.userId, churchId)) return;
    const est = await this.moduleAccess.getEstablishmentAccessForUser(user.userId, churchId);
    if (est.canMutate || est.canCreate || est.canAssignWsf) return;
    throw new ForbiddenException('Not allowed to use cell suggestions');
  }

  private parseMemberPostcode(raw: string): string {
    const spaced = sanitizeUkPostcode(raw);
    if (!spaced || !UK_POSTCODE_REGEX.test(spaced)) {
      throw new BadRequestException('Enter a valid UK postcode');
    }
    return spaced;
  }

  async suggestForPostcode(
    user: AuthUser,
    churchId: string,
    rawPostcode: string,
  ): Promise<CellBranchSuggestionsResponse> {
    await this.assertCanUseSuggestions(user, churchId);
    return this.suggestForPostcodeInternal(churchId, rawPostcode);
  }

  /** Server-side resolve (member create, establishment) — no auth user required when churchId is trusted. */
  async resolveBestBranchId(churchId: string, rawPostcode: string): Promise<string | null> {
    const spaced = sanitizeUkPostcode(rawPostcode);
    if (!spaced || !UK_POSTCODE_REGEX.test(spaced)) return null;
    const { suggestions } = await this.suggestForPostcodeInternal(churchId, spaced);
    const candidate = suggestions[0]?.branchId;
    if (!candidate) return null;
    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: candidate, churchId },
      select: { id: true },
    });
    return branch?.id ?? null;
  }

  private async suggestForPostcodeInternal(
    churchId: string,
    rawPostcode: string,
  ): Promise<CellBranchSuggestionsResponse> {
    const memberPostcode = this.parseMemberPostcode(rawPostcode);
    const memberKey = normalizeUkPostcodeKey(memberPostcode);

    const [provincesRaw, branchesRaw] = await Promise.all([
      this.prisma.cellProvince.findMany({
        where: { churchId },
        select: {
          id: true,
          postcodes: { select: { postcodeNormalized: true } },
        },
      }),
      this.prisma.cellBranch.findMany({
        where: { churchId, postcode: { not: null } },
        take: MAX_BRANCHES,
        select: {
          id: true,
          name: true,
          postcode: true,
          location: true,
          provinceId: true,
          province: { select: { name: true } },
        },
        orderBy: { name: 'asc' },
      }),
    ]);

    const provinces = provincesRaw.map((p) => ({
      id: p.id,
      postcodes: p.postcodes.map((c) => c.postcodeNormalized),
    }));

    const branches: BranchRow[] = branchesRaw.map((b) => ({
      id: b.id,
      name: b.name,
      postcode: b.postcode,
      location: b.location,
      provinceId: b.provinceId,
      provinceName: b.province?.name ?? null,
    }));

    const keys = new Set<string>([memberKey]);
    for (const b of branches) {
      if (b.postcode) keys.add(normalizeUkPostcodeKey(b.postcode));
    }

    const coordsByPostcodeKey = new Map<string, { lat: number; lng: number }>();
    const orderedKeys = [memberKey, ...[...keys].filter((k) => k !== memberKey)];
    let externalLookups = 0;
    for (const key of orderedKeys) {
      if (externalLookups >= MAX_SUGGEST_GEOCODE_MISSES_PER_REQUEST) break;
      const { coord, usedExternal } = await this.lookupCoordCached(churchId, key);
      if (coord) coordsByPostcodeKey.set(key, coord);
      if (usedExternal) externalLookups++;
    }

    const suggestions = rankCellBranchSuggestions({
      memberPostcode,
      branches,
      provinces,
      coordsByPostcodeKey,
    });

    const church = await this.prisma.church.findUnique({
      where: { id: churchId },
      select: { settings: true },
    });
    const org = parseMinistryCellsOrgFromSettings(church?.settings);
    let zoneSuggestions: CellBranchSuggestionsResponse['zoneSuggestions'];
    let suggestedZoneOrgUnitId: string | null | undefined;
    if (org.enabled) {
      const orgRows = await this.prisma.cellOrgUnit.findMany({
        where: { churchId, levelKey: { in: ['DISTRICT', 'ZONE'] } },
        select: { id: true, name: true, levelKey: true, referencePostcode: true },
      });
      const units: OrgUnitAnchorRow[] = orgRows
        .map((r) => ({
          id: r.id,
          name: r.name,
          levelKey: levelKeyFromPrisma(r.levelKey),
          referencePostcode: r.referencePostcode,
        }))
        .filter((u): u is OrgUnitAnchorRow => u.levelKey === 'district' || u.levelKey === 'zone');
      for (const u of units) {
        if (u.referencePostcode) keys.add(normalizeUkPostcodeKey(u.referencePostcode));
      }
      for (const key of [...keys].filter((k) => !coordsByPostcodeKey.has(k))) {
        if (externalLookups >= MAX_SUGGEST_GEOCODE_MISSES_PER_REQUEST) break;
        const { coord, usedExternal } = await this.lookupCoordCached(churchId, key);
        if (coord) coordsByPostcodeKey.set(key, coord);
        if (usedExternal) externalLookups++;
      }
      zoneSuggestions = rankOrgZoneSuggestions({
        memberPostcode,
        units,
        coordsByPostcodeKey,
      });
      const topZone = zoneSuggestions.find((z) => z.levelKey === 'zone');
      suggestedZoneOrgUnitId = topZone?.orgUnitId ?? zoneSuggestions[0]?.orgUnitId ?? null;
    }

    return { memberPostcode, suggestions, zoneSuggestions, suggestedZoneOrgUnitId };
  }

  private async consumeGeocodeBudget(churchId: string): Promise<boolean> {
    const budgetKey = geocodeBudgetKey(churchId);
    const current = await this.cache.get<number>(budgetKey);
    const next = (current ?? 0) + 1;
    if (next > MAX_GEOCODE_LOOKUPS_PER_CHURCH_PER_HOUR) return false;
    await this.cache.set(budgetKey, next, GEOCODE_BUDGET_WINDOW_SEC);
    return true;
  }

  private async lookupCoordCached(
    churchId: string,
    postcodeKey: string,
  ): Promise<{ coord: { lat: number; lng: number } | null; usedExternal: boolean }> {
    const cacheKey = geocodeSharedCacheKey(postcodeKey);
    const shared = await this.cache.get<
      { lat: number; lng: number } | { miss: true }
    >(cacheKey);
    if (shared) {
      if ('miss' in shared) return { coord: null, usedExternal: false };
      return { coord: shared, usedExternal: false };
    }
    const spaced = sanitizeUkPostcode(postcodeKey);
    if (!UK_POSTCODE_REGEX.test(spaced)) {
      await this.cache.set(cacheKey, { miss: true }, GEOCODE_SHARED_TTL_SEC);
      return { coord: null, usedExternal: false };
    }
    if (!(await this.consumeGeocodeBudget(churchId))) {
      this.logger.warn(`Cell suggest geocode budget exceeded for church ${churchId}`);
      return { coord: null, usedExternal: false };
    }
    try {
      const result = await this.geo.lookupPostcode(spaced);
      const entry = { lat: result.latitude, lng: result.longitude };
      await this.cache.set(cacheKey, entry, GEOCODE_SHARED_TTL_SEC);
      return { coord: entry, usedExternal: true };
    } catch (err) {
      this.logger.debug(
        `Cell suggest geocode skip ${postcodeKey}: ${err instanceof Error ? err.message : err}`,
      );
      await this.cache.set(cacheKey, { miss: true }, 3600);
      return { coord: null, usedExternal: true };
    }
  }
}