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
  ReparentCellOrgUnitSchema,
  levelKeyFromPrisma,
  levelKeyToPrisma,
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
import { hubScopeRole } from './cell-hub-scope.util';
@Injectable()
export class CellOrgHierarchyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MinistryCellsAccessService,
    private readonly securityAudit: SecurityAuditService,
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
      assistantUserIds: r.assistants.map((a) => a.userId),
      childIds: r.children.map((c) => c.id),
      branchIds: r.zoneBranches.map((b) => b.id),
    }));
  }

  async getTree(user: AuthUser, churchId: string): Promise<CellOrgTreeDto> {
    const ctx = await this.access.assertCanAccess(user, churchId);
    const settings = await this.churchSettings(churchId);
    const { enabled, ladder } = parseMinistryCellsOrgFromSettings(settings);
    const canSeeMigration = ctx.role === 'admin' || ctx.role === 'pastor';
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
    const province = parsed.levels.find((l) => l.key === 'province');
    if (!province?.enabled) {
      throw new BadRequestException('Province level cannot be disabled');
    }
    const settings = await this.churchSettings(churchId);
    const org = parseMinistryCellsOrgFromSettings(settings);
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
    if (scopeRole === 'admin' || scopeRole === 'pastor') return;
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

  private async assertCanReparent(user: AuthUser, churchId: string, unitId: string) {
    if (!user.churchId || user.churchId !== churchId) {
      throw new ForbiddenException('Workspace mismatch');
    }
    const ctx = await this.access.resolveRole(user, churchId);
    const scopeRole = hubScopeRole(ctx);
    if (scopeRole === 'admin' || scopeRole === 'pastor') return;
    if (scopeRole === 'provincialLeader' && ctx.leaderProvinceId && !ctx.isDeputy && !ctx.isOrgAssistant) {
      const unit = await this.getUnit(churchId, unitId);
      const provId = await this.provinceIdForUnit(churchId, unit);
      if (provId === ctx.leaderProvinceId) return;
    }
    throw new ForbiddenException('Re-parent requires church admin, pastor, or provincial leader');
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

    if (parsed.leaderUserId) {
      const leader = await this.prisma.user.findFirst({
        where: { id: parsed.leaderUserId, churchId, isActive: true },
        select: { id: true },
      });
      if (!leader) throw new BadRequestException('Leader user not found');
      await this.assertExclusiveOrgLeader(
        churchId,
        parsed.leaderUserId,
        unitId,
        unit.cellProvinceId,
      );
    }

    const data: {
      name?: string;
      leaderUserId?: string | null;
    } = {};
    if (parsed.name !== undefined) data.name = parsed.name;
    if (parsed.leaderUserId !== undefined) data.leaderUserId = parsed.leaderUserId;

    if (Object.keys(data).length) {
      await this.prisma.cellOrgUnit.updateMany({
        where: { id: unitId, churchId },
        data,
      });
      if (parsed.leaderUserId !== undefined && unit.cellProvinceId && parsed.leaderUserId) {
        await this.prisma.cellProvince.updateMany({
          where: { id: unit.cellProvinceId, churchId },
          data: { leaderUserId: parsed.leaderUserId },
        });
      }
    }

    if (parsed.assistantUserIds !== undefined) {
      const level = levelKeyFromPrisma(unit.levelKey);
      if (level === 'zone') {
        throw new BadRequestException('Zone leaders cannot have assistants in this phase');
      }
      for (const uid of parsed.assistantUserIds) {
        const u = await this.prisma.user.findFirst({
          where: { id: uid, churchId, isActive: true },
          select: { id: true },
        });
        if (!u) throw new BadRequestException('Assistant user not found');
      }
      await this.prisma.cellOrgUnitAssistant.deleteMany({ where: { orgUnitId: unitId, churchId } });
      if (parsed.assistantUserIds.length) {
        await this.prisma.cellOrgUnitAssistant.createMany({
          data: parsed.assistantUserIds.map((userId) => ({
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