import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DEFAULT_CELL_ORG_LADDER,
  MINISTRY_CELLS_ORG_HIERARCHY_SETTINGS_KEY,
  MINISTRY_CELLS_ORG_LADDER_SETTINGS_KEY,
  PatchCellOrgLadderSchema,
  PatchCellOrgUnitSchema,
  CreateCellOrgUnitSchema,
  ReparentCellOrgUnitSchema,
  sanitizeUkPostcode,
  levelKeyFromPrisma,
  levelKeyToPrisma,
  orgLadderHasEnabledLevel,
  parseMinistryCellsOrgFromSettings,
  type CellOrgLevelKey,
  type CellOrgTreeDto,
  type CellOrgUnitDto,
  type PatchCellOrgUnitInput,
} from '@church-hub/shared-types';
import { PrismaService } from '../../prisma/prisma.module';
import type { AuthUser } from '../auth/current-user.decorator';
import { MinistryCellsAccessService } from './ministry-cells-access.service';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import {
  filterOrgUnitsForViewer,
  provinceIdByOrgUnitId,
} from './cell-org-viewer.util';
import { hubScopeRole, isMinistryCellsHubManager } from './cell-hub-scope.util';
import { GeoService } from '../geo/geo.service';
import { syncWsfOrgMinisterRolesForUser, wsfOrgRoleForLevel } from './cell-org-minister-role.util';
import {
  resolveChurchLeaderUserId,
  revokeRefreshTokensForUser,
} from './cell-minister-role.util';

@Injectable()
export class CellOrgHierarchyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MinistryCellsAccessService,
    private readonly securityAudit: SecurityAuditService,
    private readonly geo: GeoService,
  ) {}

  private async churchSettings(churchId: string) {
    const church = await this.prisma.church.findFirst({
      where: { id: churchId },
      select: { settings: true },
    });
    if (!church) throw new NotFoundException('Church not found');
    return church.settings;
  }

  private async mergeSettings(churchId: string, patch: Record<string, unknown>) {
    const settings = await this.churchSettings(churchId);
    const current =
      settings && typeof settings === 'object' && !Array.isArray(settings)
        ? { ...(settings as Record<string, unknown>) }
        : {};
    const next = { ...current, ...patch };
    await this.prisma.church.update({
      where: { id: churchId },
      data: { settings: next },
    });
    return next;
  }

  private async assertOrgAdmin(user: AuthUser, churchId: string) {
    if (!user.churchId || user.churchId !== churchId) {
      throw new ForbiddenException('Workspace mismatch');
    }
    await this.access.assertLeadership(user, churchId);
  }

  private enabledLevelKeys(ladder: { levels: { key: CellOrgLevelKey; enabled: boolean }[] }) {
    return new Set(ladder.levels.filter((l) => l.enabled).map((l) => l.key));
  }

  private expectedParentLevel(child: CellOrgLevelKey, enabled: Set<CellOrgLevelKey>): CellOrgLevelKey | null {
    if (child === 'province') return null;
    if (child === 'district') return enabled.has('province') ? 'province' : null;
    if (child === 'zone') {
      if (enabled.has('district')) return 'district';
      if (enabled.has('province')) return 'province';
    }
    return null;
  }

  private async mapUnits(churchId: string): Promise<CellOrgUnitDto[]> {
    const rows = await this.prisma.cellOrgUnit.findMany({
      where: { churchId },
      include: {
        assistants: { select: { userId: true } },
        children: { select: { id: true } },
        zoneBranches: { select: { id: true } },
      },
      orderBy: [{ levelKey: 'asc' }, { name: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      levelKey: levelKeyFromPrisma(r.levelKey),
      name: r.name,
      parentId: r.parentId,
      leaderUserId: r.leaderUserId,
      cellProvinceId: r.cellProvinceId,
      referencePostcode: r.referencePostcode,
      assistantUserIds: r.assistants.map((a) => a.userId),
      childIds: r.children.map((c) => c.id),
      branchIds: r.zoneBranches.map((b) => b.id),
    }));
  }

  async getTree(user: AuthUser, churchId: string): Promise<CellOrgTreeDto> {
    const ctx = await this.access.assertCanAccess(user, churchId);
    const settings = await this.churchSettings(churchId);
    const { enabled, ladder } = parseMinistryCellsOrgFromSettings(settings);
    const canSeeMigration = isMinistryCellsHubManager(ctx);
    const pending = canSeeMigration
      ? await this.prisma.cellOrgMigration.findFirst({
          where: { churchId, status: 'PENDING' },
          select: { id: true },
        })
      : null;
    let units = enabled ? await this.mapUnits(churchId) : [];
    const provByUnit = provinceIdByOrgUnitId(units);
    units = filterOrgUnitsForViewer(ctx, units, provByUnit);
    return {
      enabled,
      ladder,
      units,
      pendingMigrationId: pending?.id ?? null,
    };
  }

  async patchLadder(user: AuthUser, churchId: string, raw: unknown) {
    await this.assertOrgAdmin(user, churchId);
    await this.access.assertModuleEnabled(churchId);
    const parsed = PatchCellOrgLadderSchema.parse(raw);
    const settings = await this.churchSettings(churchId);
    const org = parseMinistryCellsOrgFromSettings(settings);
    if (org.enabled && !orgLadderHasEnabledLevel(parsed)) {
      throw new BadRequestException(
        'At least one org level must stay enabled while the org hierarchy is active',
      );
    }
    if (org.enabled) {
      const prev = org.ladder.levels;
      for (const level of parsed.levels) {
        const was = prev.find((l) => l.key === level.key);
        if (was?.enabled && !level.enabled) {
          const count = await this.prisma.cellOrgUnit.count({
            where: { churchId, levelKey: levelKeyToPrisma(level.key) },
          });
          if (count > 0) {
            throw new BadRequestException(
              `Cannot disable ${level.key} while org units exist at that level`,
            );
          }
        }
      }
    }
    await this.mergeSettings(churchId, {
      [MINISTRY_CELLS_ORG_LADDER_SETTINGS_KEY]: parsed,
    });
    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_ORG_LADDER_UPDATED',
      targetType: 'Church',
      targetId: churchId,
    });
    return this.getTree(user, churchId);
  }

  private async getUnit(churchId: string, unitId: string) {
    const unit = await this.prisma.cellOrgUnit.findFirst({
      where: { id: unitId, churchId },
    });
    if (!unit) throw new NotFoundException('Org unit not found');
    return unit;
  }

  private async provinceIdForUnit(churchId: string, unit: { id: string; cellProvinceId: string | null; parentId: string | null }) {
    if (unit.cellProvinceId) return unit.cellProvinceId;
    type UnitLink = { id: string; cellProvinceId: string | null; parentId: string | null };
    let current: UnitLink | null = unit;
    const seen = new Set<string>();
    while (current?.parentId && !seen.has(current.id)) {
      seen.add(current.id);
      const parent: UnitLink | null = await this.prisma.cellOrgUnit.findFirst({
        where: { id: current.parentId, churchId },
        select: { id: true, cellProvinceId: true, parentId: true },
      });
      if (!parent) break;
      if (parent.cellProvinceId) return parent.cellProvinceId;
      current = parent;
    }
    return null;
  }

  private async assertCanMutateUnit(user: AuthUser, churchId: string, unitId: string) {
    if (!user.churchId || user.churchId !== churchId) {
      throw new ForbiddenException('Workspace mismatch');
    }
    const ctx = await this.access.resolveRole(user, churchId);
    const scopeRole = hubScopeRole(ctx);
    if (isMinistryCellsHubManager(ctx)) return;
    if (
      (scopeRole === 'zonalLeader' || scopeRole === 'districtLeader') &&
      ctx.leaderOrgUnitId === unitId
    ) {
      return;
    }
    if (scopeRole === 'provincialLeader' && ctx.leaderProvinceId && !ctx.isDeputy) {
      const unit = await this.getUnit(churchId, unitId);
      const provId = await this.provinceIdForUnit(churchId, unit);
      if (provId === ctx.leaderProvinceId) return;
    }
    if (scopeRole === 'provincialLeader' && ctx.isOrgAssistant && ctx.leaderOrgUnitId === unitId) {
      return;
    }
    throw new ForbiddenException('Not allowed to change this org unit');
  }

  private async assertHubStructureManager(user: AuthUser, churchId: string) {
    if (!user.churchId || user.churchId !== churchId) {
      throw new ForbiddenException('Workspace mismatch');
    }
    const ctx = await this.access.resolveRole(user, churchId);
    if (!isMinistryCellsHubManager(ctx)) {
      throw new ForbiddenException('Structure drag-and-drop requires church or WSF leadership');
    }
  }

  private async assertCanReparent(user: AuthUser, churchId: string, unitId: string) {
    if (!user.churchId || user.churchId !== churchId) {
      throw new ForbiddenException('Workspace mismatch');
    }
    const ctx = await this.access.resolveRole(user, churchId);
    const scopeRole = hubScopeRole(ctx);
    if (isMinistryCellsHubManager(ctx)) return;
    if (scopeRole === 'provincialLeader' && ctx.leaderProvinceId && !ctx.isDeputy && !ctx.isOrgAssistant) {
      const unit = await this.getUnit(churchId, unitId);
      const provId = await this.provinceIdForUnit(churchId, unit);
      if (provId === ctx.leaderProvinceId) return;
    }
    throw new ForbiddenException('Re-parent requires church admin, pastor, or provincial leader');
  }

  private async normalizeReferencePostcode(
    level: CellOrgLevelKey,
    raw: string | null | '' | undefined,
  ): Promise<string | null | undefined> {
    if (raw === undefined) return undefined;
    if (level === 'province') {
      throw new BadRequestException('Reference postcode applies to district and zone units only');
    }
    if (raw === null || raw === '') return null;
    await this.geo.lookupPostcode(String(raw));
    return sanitizeUkPostcode(String(raw));
  }

  private childLevelForParent(
    parentLevel: CellOrgLevelKey,
    enabled: Set<CellOrgLevelKey>,
  ): CellOrgLevelKey {
    if (parentLevel === 'province') {
      if (enabled.has('district')) return 'district';
      if (enabled.has('zone')) return 'zone';
      throw new BadRequestException('No child org level enabled under province');
    }
    if (parentLevel === 'district') {
      if (enabled.has('zone')) return 'zone';
      throw new BadRequestException('Zone level is disabled in the org ladder');
    }
    throw new BadRequestException('Cannot add children under a zone');
  }

  private async assertSiblingNameAvailable(
    churchId: string,
    parentId: string | null,
    name: string,
    excludeUnitId?: string,
  ) {
    const clash = await this.prisma.cellOrgUnit.findFirst({
      where: {
        churchId,
        parentId,
        ...(excludeUnitId ? { id: { not: excludeUnitId } } : {}),
        name: { equals: name, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (clash) {
      throw new BadRequestException('Org unit name must be unique among siblings');
    }
  }

  private async assertExclusiveOrgLeader(
    churchId: string,
    userId: string,
    excludeUnitId?: string,
    excludeProvinceId?: string | null,
  ) {
    const existing = await this.prisma.cellOrgUnit.findFirst({
      where: {
        churchId,
        leaderUserId: userId,
        ...(excludeUnitId ? { id: { not: excludeUnitId } } : {}),
      },
      select: { id: true, name: true, levelKey: true },
    });
    if (existing) {
      throw new BadRequestException(
        `User already leads org unit ${existing.name} (${existing.levelKey})`,
      );
    }
    const provinceLead = await this.prisma.cellProvince.findFirst({
      where: {
        churchId,
        leaderUserId: userId,
        ...(excludeProvinceId ? { id: { not: excludeProvinceId } } : {}),
      },
      select: { id: true, name: true },
    });
    if (provinceLead) {
      throw new BadRequestException(`User already leads province ${provinceLead.name}`);
    }
  }

  async patchUnit(
    user: AuthUser,
    churchId: string,
    unitId: string,
    raw: PatchCellOrgUnitInput,
  ) {
    const settings = await this.churchSettings(churchId);
    const { enabled } = parseMinistryCellsOrgFromSettings(settings);
    if (!enabled) throw new BadRequestException('Org hierarchy is not enabled');
    await this.assertCanMutateUnit(user, churchId, unitId);
    const parsed = PatchCellOrgUnitSchema.parse(raw);
    const unit = await this.getUnit(churchId, unitId);

    let resolvedLeaderUserId: string | null | undefined = parsed.leaderUserId;
    if (parsed.leaderUserId) {
      resolvedLeaderUserId = await resolveChurchLeaderUserId(
        this.prisma,
        churchId,
        parsed.leaderUserId,
      );
      await this.assertExclusiveOrgLeader(
        churchId,
        resolvedLeaderUserId,
        unitId,
        unit.cellProvinceId,
      );
    }

    const level = levelKeyFromPrisma(unit.levelKey);

    const data: {
      name?: string;
      leaderUserId?: string | null;
      referencePostcode?: string | null;
    } = {};
    if (parsed.name !== undefined) {
      await this.assertSiblingNameAvailable(churchId, unit.parentId, parsed.name.trim(), unitId);
      data.name = parsed.name.trim();
    }
    if (parsed.leaderUserId !== undefined) data.leaderUserId = resolvedLeaderUserId ?? null;
    if (parsed.referencePostcode !== undefined) {
      data.referencePostcode = await this.normalizeReferencePostcode(
        level,
        parsed.referencePostcode === '' ? null : parsed.referencePostcode,
      );
    }

    const prevLeaderUserId = unit.leaderUserId;

    if (Object.keys(data).length) {
      await this.prisma.cellOrgUnit.updateMany({
        where: { id: unitId, churchId },
        data,
      });
      if (parsed.leaderUserId !== undefined && unit.cellProvinceId && resolvedLeaderUserId) {
        await this.prisma.cellProvince.updateMany({
          where: { id: unit.cellProvinceId, churchId },
          data: { leaderUserId: resolvedLeaderUserId },
        });
      }
    }

    if (parsed.leaderUserId !== undefined) {
      const roleName = wsfOrgRoleForLevel(level);
      if (prevLeaderUserId && prevLeaderUserId !== resolvedLeaderUserId) {
        await syncWsfOrgMinisterRolesForUser(this.prisma, churchId, prevLeaderUserId);
      }
      if (resolvedLeaderUserId && roleName) {
        await syncWsfOrgMinisterRolesForUser(this.prisma, churchId, resolvedLeaderUserId);
        await revokeRefreshTokensForUser(this.prisma, resolvedLeaderUserId);
      }
      if (resolvedLeaderUserId === null && prevLeaderUserId) {
        await syncWsfOrgMinisterRolesForUser(this.prisma, churchId, prevLeaderUserId);
        await revokeRefreshTokensForUser(this.prisma, prevLeaderUserId);
      }
    }

    if (parsed.assistantUserIds !== undefined) {
      if (level === 'zone') {
        throw new BadRequestException('Zone leaders cannot have assistants in this phase');
      }
      const resolvedAssistants: string[] = [];
      for (const uid of parsed.assistantUserIds) {
        try {
          resolvedAssistants.push(
            await resolveChurchLeaderUserId(this.prisma, churchId, uid),
          );
        } catch {
          throw new BadRequestException('Assistant user not found');
        }
      }
      await this.prisma.cellOrgUnitAssistant.deleteMany({ where: { orgUnitId: unitId, churchId } });
      if (resolvedAssistants.length) {
        await this.prisma.cellOrgUnitAssistant.createMany({
          data: resolvedAssistants.map((userId) => ({
            churchId,
            orgUnitId: unitId,
            userId,
          })),
        });
      }
    }

    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_ORG_UNIT_UPDATED',
      targetType: 'CellOrgUnit',
      targetId: unitId,
    });

    return this.getTree(user, churchId);
  }

  async createChildUnit(user: AuthUser, churchId: string, raw: unknown) {
    const settings = await this.churchSettings(churchId);
    const { enabled, ladder } = parseMinistryCellsOrgFromSettings(settings);
    if (!enabled) throw new BadRequestException('Org hierarchy is not enabled');
    await this.assertOrgAdmin(user, churchId);
    const parsed = CreateCellOrgUnitSchema.parse(raw);
    const parent = await this.getUnit(churchId, parsed.parentId);
    const parentLevel = levelKeyFromPrisma(parent.levelKey);
    const enabledKeys = this.enabledLevelKeys(ladder);
    const childLevel = this.childLevelForParent(parentLevel, enabledKeys);
    await this.assertSiblingNameAvailable(churchId, parsed.parentId, parsed.name);
    const referencePostcode = parsed.referencePostcode
      ? ((await this.normalizeReferencePostcode(childLevel, parsed.referencePostcode)) ?? null)
      : null;
    const created = await this.prisma.cellOrgUnit.create({
      data: {
        churchId,
        parentId: parsed.parentId,
        name: parsed.name,
        levelKey: levelKeyToPrisma(childLevel),
        referencePostcode,
        cellProvinceId: null,
      },
    });
    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_ORG_UNIT_CREATED',
      targetType: 'CellOrgUnit',
      targetId: created.id,
      metadata: { parentId: parsed.parentId, levelKey: childLevel },
    });
    return this.getTree(user, churchId);
  }

  async reparentUnit(user: AuthUser, churchId: string, unitId: string, raw: unknown) {
    const settings = await this.churchSettings(churchId);
    const { enabled, ladder } = parseMinistryCellsOrgFromSettings(settings);
    if (!enabled) throw new BadRequestException('Org hierarchy is not enabled');
    await this.assertCanReparent(user, churchId, unitId);
    const { parentId } = ReparentCellOrgUnitSchema.parse(raw);
    const unit = await this.getUnit(churchId, unitId);
    const level = levelKeyFromPrisma(unit.levelKey);
    if (level === 'province') {
      throw new BadRequestException('Province units cannot be re-parented');
    }

    const enabledKeys = this.enabledLevelKeys(ladder);
    const expectedParent = this.expectedParentLevel(level, enabledKeys);
    if (!expectedParent) {
      throw new BadRequestException('Level is disabled in the org ladder');
    }

    if (!parentId) {
      throw new BadRequestException('Parent is required for this org level');
    }

    const parent = await this.getUnit(churchId, parentId);
    const parentLevel = levelKeyFromPrisma(parent.levelKey);
    if (parentLevel !== expectedParent) {
      throw new BadRequestException(`Parent must be a ${expectedParent} unit`);
    }

    await this.prisma.cellOrgUnit.updateMany({
      where: { id: unitId, churchId },
      data: { parentId },
    });

    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_ORG_UNIT_REPARENTED',
      targetType: 'CellOrgUnit',
      targetId: unitId,
      metadata: { parentId },
    });

    return this.getTree(user, churchId);
  }

  async assignBranchToZone(
    user: AuthUser,
    churchId: string,
    zoneUnitId: string,
    branchId: string,
  ) {
    const settings = await this.churchSettings(churchId);
    const { enabled } = parseMinistryCellsOrgFromSettings(settings);
    if (!enabled) throw new BadRequestException('Org hierarchy is not enabled');
    await this.assertHubStructureManager(user, churchId);
    const zone = await this.getUnit(churchId, zoneUnitId);
    if (levelKeyFromPrisma(zone.levelKey) !== 'zone') {
      throw new BadRequestException('Target must be a zone org unit');
    }
    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      select: { id: true, provinceId: true },
    });
    if (!branch) throw new NotFoundException('Cell branch not found');
    const zoneProvinceId = await this.provinceIdForUnit(churchId, zone);
    if (branch.provinceId && zoneProvinceId && branch.provinceId !== zoneProvinceId) {
      throw new BadRequestException('Cell province must match the zone province');
    }
    const wrote = await this.prisma.cellBranch.updateMany({
      where: { id: branchId, churchId },
      data: { zoneOrgUnitId: zoneUnitId },
    });
    if (wrote.count !== 1) throw new NotFoundException('Cell branch not found');
    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_BRANCH_ZONE_ASSIGNED',
      targetType: 'CellBranch',
      targetId: branchId,
      metadata: { zoneOrgUnitId: zoneUnitId },
    });
    return this.getTree(user, churchId);
  }

  async deleteOrgUnit(user: AuthUser, churchId: string, unitId: string) {
    const settings = await this.churchSettings(churchId);
    const { enabled } = parseMinistryCellsOrgFromSettings(settings);
    if (!enabled) throw new BadRequestException('Org hierarchy is not enabled');
    await this.assertOrgAdmin(user, churchId);
    await this.getUnit(churchId, unitId);

    const all = await this.prisma.cellOrgUnit.findMany({
      where: { churchId },
      select: {
        id: true,
        parentId: true,
        levelKey: true,
        leaderUserId: true,
        cellProvinceId: true,
      },
    });
    const childrenByParent = new Map<string, string[]>();
    for (const row of all) {
      if (!row.parentId) continue;
      const list = childrenByParent.get(row.parentId) ?? [];
      list.push(row.id);
      childrenByParent.set(row.parentId, list);
    }
    const subtreeIds: string[] = [];
    const stack = [unitId];
    while (stack.length) {
      const id = stack.pop()!;
      subtreeIds.push(id);
      for (const childId of childrenByParent.get(id) ?? []) stack.push(childId);
    }
    const subtreeSet = new Set(subtreeIds);
    const linkedProvinceIds = [
      ...new Set(
        all
          .filter(
            (row) =>
              subtreeSet.has(row.id) &&
              row.levelKey === 'PROVINCE' &&
              row.cellProvinceId,
          )
          .map((row) => row.cellProvinceId as string),
      ),
    ];

    const zoneIds = all
      .filter((row) => subtreeIds.includes(row.id) && row.levelKey === 'ZONE')
      .map((row) => row.id);
    if (zoneIds.length) {
      await this.prisma.cellBranch.updateMany({
        where: { churchId, zoneOrgUnitId: { in: zoneIds } },
        data: { zoneOrgUnitId: null },
      });
    }

    const depthOf = (id: string): number => {
      const row = all.find((r) => r.id === id);
      if (!row?.parentId || !subtreeIds.includes(row.parentId)) return 0;
      return depthOf(row.parentId) + 1;
    };
    const ordered = [...subtreeIds].sort((a, b) => depthOf(b) - depthOf(a));

    for (const id of ordered) {
      const row = all.find((r) => r.id === id);
      if (row?.leaderUserId) {
        await syncWsfOrgMinisterRolesForUser(this.prisma, churchId, row.leaderUserId);
        await revokeRefreshTokensForUser(this.prisma, row.leaderUserId);
      }
      await this.prisma.cellOrgUnitAssistant.deleteMany({ where: { orgUnitId: id, churchId } });
      await this.prisma.cellOrgUnit.deleteMany({ where: { id, churchId } });
    }

    for (const provinceId of linkedProvinceIds) {
      const former = await this.prisma.cellProvince.findFirst({
        where: { id: provinceId, churchId },
        select: { leaderUserId: true },
      });
      await this.prisma.cellProvince.deleteMany({
        where: { id: provinceId, churchId },
      });
      if (former?.leaderUserId) {
        await syncWsfOrgMinisterRolesForUser(
          this.prisma,
          churchId,
          former.leaderUserId,
        );
        await revokeRefreshTokensForUser(this.prisma, former.leaderUserId);
      }
    }

    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_ORG_UNIT_DELETED',
      targetType: 'CellOrgUnit',
      targetId: unitId,
    });
    return this.getTree(user, churchId);
  }

  async setHierarchyEnabled(churchId: string, enabled: boolean) {
    await this.mergeSettings(churchId, {
      [MINISTRY_CELLS_ORG_HIERARCHY_SETTINGS_KEY]: enabled,
      ...(enabled
        ? {}
        : {
            [MINISTRY_CELLS_ORG_LADDER_SETTINGS_KEY]: DEFAULT_CELL_ORG_LADDER,
          }),
    });
  }
}