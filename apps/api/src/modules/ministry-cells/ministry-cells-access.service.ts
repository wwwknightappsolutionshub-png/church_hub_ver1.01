import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { parseMinistryCellsOrgFromSettings, parseTenantModulesFromSettings } from '@church-hub/shared-types';
import {
  provinceIdForOrgUnit,
  zoneOrgUnitIdsForOrgLeader,
} from './cell-org-scope.util';
import { hubScopeRole, isMinistryCellsHubManager } from './cell-hub-scope.util';
import type { AuthUser } from '../auth/current-user.decorator';
import { isCellDeputyRole, type CellDeputyRole } from './cell-leadership-deputies';

export type MinistryCellsRole =
  | 'admin'
  | 'pastor'
  | 'wsfAdmin'
  | 'wsfLeadPastor'
  | 'provincialLeader'
  | 'districtLeader'
  | 'zonalLeader'
  | 'cellLeader'
  | 'none';

export type HubOrgRole = 'provincialLeader' | 'districtLeader' | 'zonalLeader';

export type MinistryCellsResolved = {
  role: MinistryCellsRole;
  leaderBranchId: string | null;
  leaderProvinceId: string | null;
  leaderOrgUnitId: string | null;
  /** When `role` is cellLeader but user also holds a z/d/p org seat (Phase 2+3 hub APIs). */
  hubOrgRole: HubOrgRole | null;
  /** Zone org units visible when role is zonal/district leader (hierarchy on). */
  scopedZoneOrgUnitIds: string[];
  orgHierarchyEnabled: boolean;
  /** True when access comes from ASSISTANT/SECRETARY, not primary leaderUserId. */
  isDeputy: boolean;
  /** Org unit assistant (district/province), not primary z/d/p leader seat. */
  isOrgAssistant: boolean;
  deputyRole: CellDeputyRole | null;
  deputyBranchIds: string[];
  deputyProvinceIds: string[];
};

export type CellMembershipLeadsHubRole =
  | 'admin'
  | 'pastor'
  | 'provincialLeader'
  | 'districtLeader'
  | 'zonalLeader';

export type CellMembershipLeadsHub = {
  role: CellMembershipLeadsHubRole;
  leaderProvinceId: string | null;
  scopedZoneOrgUnitIds: string[];
  orgHierarchyEnabled: boolean;
};

const emptyResolved = (): MinistryCellsResolved => ({
  role: 'none',
  leaderBranchId: null,
  leaderProvinceId: null,
  leaderOrgUnitId: null,
  hubOrgRole: null,
  scopedZoneOrgUnitIds: [],
  orgHierarchyEnabled: false,
  isDeputy: false,
  isOrgAssistant: false,
  deputyRole: null,
  deputyBranchIds: [],
  deputyProvinceIds: [],
});

@Injectable()
export class MinistryCellsAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async assertModuleEnabled(churchId: string) {
    const church = await this.prisma.church.findUnique({
      where: { id: churchId },
      select: { settings: true },
    });
    if (!church) throw new NotFoundException('Church not found');
    const modules = parseTenantModulesFromSettings(church.settings);
    if (modules.ministryCells === false) {
      throw new ForbiddenException('Ministry/Cells is not enabled for your church');
    }
  }

  isChurchLeadership(user: AuthUser): boolean {
    return (user.roles ?? []).some((r) => r === 'ADMIN' || r === 'PASTOR');
  }

  /** Cell Membership Leads hub (Phase 3: org subtree for zonal/district when hierarchy enabled). */
  async assertCellMembershipLeadsHub(
    user: AuthUser,
    churchId: string,
  ): Promise<CellMembershipLeadsHub> {
    await this.assertModuleEnabled(churchId);
    if (!user.churchId || user.churchId !== churchId) {
      throw new ForbiddenException('Workspace mismatch');
    }
    const ctx = await this.resolveRole(user, churchId);
    if (ctx.isDeputy || ctx.isOrgAssistant) {
      throw new ForbiddenException('Cell Membership Leads is not available for deputies or org assistants');
    }
    if (isMinistryCellsHubManager(ctx)) {
      const org = await this.orgSettings(churchId);
      const hubRole =
        ctx.role === 'pastor'
          ? 'pastor'
          : ctx.role === 'admin'
            ? 'admin'
            : 'admin';
      return {
        role: hubRole,
        leaderProvinceId: null,
        scopedZoneOrgUnitIds: [],
        orgHierarchyEnabled: org.enabled,
      };
    }
    if (ctx.role === 'provincialLeader' && ctx.leaderProvinceId) {
      return {
        role: 'provincialLeader',
        leaderProvinceId: ctx.leaderProvinceId,
        scopedZoneOrgUnitIds: ctx.scopedZoneOrgUnitIds,
        orgHierarchyEnabled: ctx.orgHierarchyEnabled,
      };
    }
    const leadsOrgRole =
      ctx.role === 'zonalLeader' || ctx.role === 'districtLeader'
        ? ctx.role
        : ctx.role === 'cellLeader' && ctx.hubOrgRole
          ? ctx.hubOrgRole
          : null;
    if (
      ctx.orgHierarchyEnabled &&
      (leadsOrgRole === 'zonalLeader' || leadsOrgRole === 'districtLeader') &&
      ctx.scopedZoneOrgUnitIds.length > 0
    ) {
      return {
        role: leadsOrgRole,
        leaderProvinceId: ctx.leaderProvinceId,
        scopedZoneOrgUnitIds: ctx.scopedZoneOrgUnitIds,
        orgHierarchyEnabled: true,
      };
    }
    if (
      ctx.role === 'cellLeader' &&
      ctx.hubOrgRole === 'provincialLeader' &&
      ctx.leaderProvinceId
    ) {
      return {
        role: 'provincialLeader',
        leaderProvinceId: ctx.leaderProvinceId,
        scopedZoneOrgUnitIds: ctx.scopedZoneOrgUnitIds,
        orgHierarchyEnabled: ctx.orgHierarchyEnabled,
      };
    }
    throw new ForbiddenException(
      'Cell Membership Leads requires church admin, pastor, provincial leader, or org zonal/district leader',
    );
  }

  private async userRoleNames(user: AuthUser, churchId: string): Promise<string[]> {
    const rows = await this.prisma.userRole.findMany({
      where: {
        userId: user.userId,
        user: { churchId, isActive: true },
      },
      include: { role: true },
    });
    return rows.map((r) => r.role.name);
  }

  private async orgSettings(churchId: string) {
    const church = await this.prisma.church.findUnique({
      where: { id: churchId },
      select: { settings: true },
    });
    return parseMinistryCellsOrgFromSettings(church?.settings);
  }

  private async resolveOrgLeadership(
    userId: string,
    churchId: string,
    orgEnabled: boolean,
    base: MinistryCellsResolved,
  ): Promise<MinistryCellsResolved | null> {
    if (!orgEnabled) return null;

    const orgLead = await this.prisma.cellOrgUnit.findFirst({
      where: { churchId, leaderUserId: userId },
      select: { id: true, levelKey: true, cellProvinceId: true, parentId: true },
    });
    if (orgLead) {
      const scopedZoneOrgUnitIds = await zoneOrgUnitIdsForOrgLeader(
        this.prisma,
        churchId,
        orgLead.id,
        orgLead.levelKey,
      );
      const leaderProvinceId = await provinceIdForOrgUnit(this.prisma, churchId, orgLead);
      if (orgLead.levelKey === 'ZONE') {
        return {
          ...base,
          role: 'zonalLeader',
          leaderOrgUnitId: orgLead.id,
          leaderProvinceId,
          scopedZoneOrgUnitIds,
          orgHierarchyEnabled: true,
        };
      }
      if (orgLead.levelKey === 'DISTRICT') {
        return {
          ...base,
          role: 'districtLeader',
          leaderOrgUnitId: orgLead.id,
          leaderProvinceId,
          scopedZoneOrgUnitIds,
          orgHierarchyEnabled: true,
        };
      }
      return {
        ...base,
        role: 'provincialLeader',
        leaderOrgUnitId: orgLead.id,
        leaderProvinceId,
        scopedZoneOrgUnitIds,
        orgHierarchyEnabled: true,
      };
    }

    const assistant = await this.prisma.cellOrgUnitAssistant.findFirst({
      where: { churchId, userId },
      select: { orgUnitId: true },
    });
    if (assistant) {
      const unit = await this.prisma.cellOrgUnit.findFirst({
        where: { id: assistant.orgUnitId, churchId },
        select: { id: true, levelKey: true, cellProvinceId: true, parentId: true },
      });
      if (unit && unit.levelKey !== 'ZONE') {
        const scopedZoneOrgUnitIds = await zoneOrgUnitIdsForOrgLeader(
          this.prisma,
          churchId,
          unit.id,
          unit.levelKey,
        );
        const leaderProvinceId = await provinceIdForOrgUnit(this.prisma, churchId, unit);
        return {
          ...base,
          role: 'provincialLeader',
          leaderOrgUnitId: unit.id,
          leaderProvinceId,
          scopedZoneOrgUnitIds,
          orgHierarchyEnabled: true,
          isOrgAssistant: true,
        };
      }
    }
    return null;
  }

  async resolveRole(user: AuthUser, churchId: string): Promise<MinistryCellsResolved> {
    const empty = emptyResolved();

    if (!user.churchId || user.churchId !== churchId) {
      return empty;
    }
    const org = await this.orgSettings(churchId);
    const base = { ...empty, orgHierarchyEnabled: org.enabled };

    const roles = await this.userRoleNames(user, churchId);
    if (roles.includes('ADMIN')) {
      return { ...base, role: 'admin' };
    }
    if (roles.includes('PASTOR')) {
      return { ...base, role: 'pastor' };
    }
    if (roles.includes('WSF_LEAD_PASTOR')) {
      return { ...base, role: 'wsfLeadPastor' };
    }
    if (roles.includes('WSF_ADMIN')) {
      return { ...base, role: 'wsfAdmin' };
    }

    const branch = await this.prisma.cellBranch.findFirst({
      where: { churchId, leaderUserId: user.userId },
      select: { id: true },
    });

    const fromOrg = await this.resolveOrgLeadership(user.userId, churchId, org.enabled, base);
    if (fromOrg && branch) {
      const hubOrgRole: HubOrgRole | null =
        fromOrg.role === 'provincialLeader' ||
        fromOrg.role === 'districtLeader' ||
        fromOrg.role === 'zonalLeader'
          ? fromOrg.role
          : null;
      return {
        ...fromOrg,
        role: 'cellLeader',
        leaderBranchId: branch.id,
        hubOrgRole,
      };
    }
    if (fromOrg) return fromOrg;

    const province = await this.prisma.cellProvince.findFirst({
      where: { churchId, leaderUserId: user.userId },
      select: { id: true },
    });
    if (province) {
      return {
        ...base,
        role: 'provincialLeader',
        leaderProvinceId: province.id,
      };
    }

    if (branch) {
      return {
        ...base,
        role: 'cellLeader',
        leaderBranchId: branch.id,
      };
    }

    const deputies = await this.prisma.cellLeadershipDeputy.findMany({
      where: { churchId, userId: user.userId },
      select: { scope: true, branchId: true, provinceId: true, role: true },
    });
    if (!deputies.length) return base;

    const deputyBranchIds = deputies
      .filter((d) => d.scope === 'BRANCH' && d.branchId)
      .map((d) => d.branchId!) ;
    const deputyProvinceIds = deputies
      .filter((d) => d.scope === 'PROVINCE' && d.provinceId)
      .map((d) => d.provinceId!);
    const primaryDeputy = deputies[0];
    const deputyRole = isCellDeputyRole(primaryDeputy.role) ? primaryDeputy.role : null;

    if (deputyProvinceIds.length) {
      return {
        ...base,
        role: 'provincialLeader',
        leaderProvinceId: deputyProvinceIds[0] ?? null,
        isDeputy: true,
        deputyRole,
        deputyBranchIds,
        deputyProvinceIds,
      };
    }

    return {
      ...base,
      role: 'cellLeader',
      leaderBranchId: deputyBranchIds[0] ?? null,
      isDeputy: true,
      deputyRole,
      deputyBranchIds,
      deputyProvinceIds,
    };
  }

  /** Re-check DB on every ministry-cells request (not JWT role cache alone). */
  private async assertActiveTenantUser(user: AuthUser, churchId: string) {
    if (!user.churchId || user.churchId !== churchId) {
      throw new ForbiddenException('Workspace mismatch');
    }
    const row = await this.prisma.user.findFirst({
      where: { id: user.userId, churchId, isActive: true },
      select: { id: true },
    });
    if (!row) {
      throw new ForbiddenException('Account is inactive or not in this church workspace');
    }
  }

  async assertCanAccess(user: AuthUser, churchId: string) {
    await this.assertModuleEnabled(churchId);
    await this.assertActiveTenantUser(user, churchId);
    const ctx = await this.resolveRole(user, churchId);
    if (
      ctx.role !== 'admin' &&
      ctx.role !== 'pastor' &&
      ctx.role !== 'wsfAdmin' &&
      ctx.role !== 'wsfLeadPastor' &&
      ctx.role !== 'provincialLeader' &&
      ctx.role !== 'districtLeader' &&
      ctx.role !== 'zonalLeader' &&
      ctx.role !== 'cellLeader'
    ) {
      throw new ForbiddenException(
        'Ministry/Cells access requires church leadership or an assigned cell role',
      );
    }
    return ctx;
  }

  async assertBranchAccess(user: AuthUser, churchId: string, branchId: string) {
    const ctx = await this.assertCanAccess(user, churchId);
    if (isMinistryCellsHubManager(ctx)) return ctx;
    if (ctx.deputyBranchIds.includes(branchId)) return ctx;
    if (ctx.leaderBranchId === branchId) return ctx;
    const scopeRole = hubScopeRole(ctx);
    if (
      (scopeRole === 'zonalLeader' || scopeRole === 'districtLeader') &&
      ctx.orgHierarchyEnabled &&
      ctx.scopedZoneOrgUnitIds.length
    ) {
      const branch = await this.prisma.cellBranch.findFirst({
        where: {
          id: branchId,
          churchId,
          zoneOrgUnitId: { in: ctx.scopedZoneOrgUnitIds },
        },
        select: { id: true },
      });
      if (!branch) {
        throw new ForbiddenException('You can only access cells in your org area');
      }
      return ctx;
    }
    if (scopeRole === 'provincialLeader' && ctx.leaderProvinceId) {
      const branch = await this.prisma.cellBranch.findFirst({
        where: { id: branchId, churchId, provinceId: ctx.leaderProvinceId },
        select: { id: true },
      });
      if (!branch) {
        throw new ForbiddenException('You can only access cells in your province');
      }
      return ctx;
    }
    throw new ForbiddenException('You can only access your assigned cell branch');
  }

  private async assertBranchMinisterOrDeputy(
    ctx: MinistryCellsResolved,
    user: AuthUser,
    churchId: string,
    branchId: string,
  ) {
    if (ctx.deputyBranchIds.includes(branchId)) return ctx;
    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      select: { leaderUserId: true },
    });
    if (!branch) throw new NotFoundException('Branch not found');
    if (branch.leaderUserId === user.userId) return ctx;
    throw new ForbiddenException(
      'Only the cell minister or their Assistant/Secretary can perform this action',
    );
  }

  /** Roll call, poke, and similar actions for a single cell — not province-wide oversight. */
  async assertBranchMinisterWrite(user: AuthUser, churchId: string, branchId: string) {
    const ctx = await this.assertCanAccess(user, churchId);
    if (isMinistryCellsHubManager(ctx)) return ctx;
    return this.assertBranchMinisterOrDeputy(ctx, user, churchId, branchId);
  }

  async assertLeadership(user: AuthUser, churchId: string) {
    const ctx = await this.assertCanAccess(user, churchId);
    if (!isMinistryCellsHubManager(ctx)) {
      throw new ForbiddenException(
        'Church admin, pastor, WSF admin, or WSF lead pastor access required',
      );
    }
    return ctx;
  }

  async assertProvinceLeadership(user: AuthUser, churchId: string, provinceId: string) {
    const ctx = await this.assertCanAccess(user, churchId);
    if (isMinistryCellsHubManager(ctx)) return ctx;
    if (ctx.deputyProvinceIds.includes(provinceId)) return ctx;
    if (ctx.role === 'provincialLeader' && ctx.leaderProvinceId === provinceId) {
      return ctx;
    }
    throw new ForbiddenException('Provincial leader access required for this province');
  }

  /**
   * Assign Assistant/Secretary on a branch: church staff or the primary cell minister.
   * Province assign remains the primary provincial leader or church staff.
   */
  async assertCanAssignDeputies(
    user: AuthUser,
    churchId: string,
    scope: { branchId?: string; provinceId?: string },
  ) {
    const ctx = await this.assertCanAccess(user, churchId);
    if (isMinistryCellsHubManager(ctx)) return ctx;
    if (scope.branchId) {
      const branch = await this.prisma.cellBranch.findFirst({
        where: { id: scope.branchId, churchId },
        select: { leaderUserId: true },
      });
      if (!branch) throw new NotFoundException('Branch not found');
      if (branch.leaderUserId === user.userId) return ctx;
      throw new ForbiddenException(
        'Only the cell minister or church staff can assign Assistant or Secretary',
      );
    }
    if (scope.provinceId) {
      if (ctx.isDeputy) {
        throw new ForbiddenException(
          'Province Assistants and Secretaries cannot assign leadership roles',
        );
      }
      const province = await this.prisma.cellProvince.findFirst({
        where: { id: scope.provinceId, churchId },
        select: { leaderUserId: true },
      });
      if (!province) throw new NotFoundException('Province not found');
      if (province.leaderUserId === user.userId) return ctx;
      throw new ForbiddenException(
        'Only the provincial leader or church staff can assign Assistant or Secretary',
      );
    }
    throw new ForbiddenException('Branch or province is required');
  }

  /** WSF Secretary comments: cell minister, deputy, or church/WSF hub staff — not zonal/district oversight reads. */
  canViewAttendanceNotes(ctx: MinistryCellsResolved, branchId: string): boolean {
    if (ctx.role === 'wsfAdmin' || isMinistryCellsHubManager(ctx)) return true;
    if (ctx.leaderBranchId === branchId) return true;
    if (ctx.deputyBranchIds.includes(branchId)) return true;
    return false;
  }

  async assertCanWriteAttendanceNotes(user: AuthUser, churchId: string, branchId: string) {
    const ctx = await this.assertCanAccess(user, churchId);
    if (ctx.role === 'wsfAdmin' || ctx.role === 'wsfLeadPastor') {
      throw new ForbiddenException(
        'WSF operations roles cannot author attendance comments; ministers submit comments for the Secretary',
      );
    }
    if (ctx.role === 'admin' || ctx.role === 'pastor') return ctx;
    try {
      return await this.assertBranchMinisterOrDeputy(ctx, user, churchId, branchId);
    } catch (e) {
      if (e instanceof ForbiddenException) {
        throw new ForbiddenException(
          'Only the cell minister, their Assistant/Secretary, or church admin/pastor can add attendance comments for the Secretary',
        );
      }
      throw e;
    }
  }

  /** Branch deputy removal: church admin or pastor only (ministers request via support). */
  async assertCanRemoveBranchDeputies(user: AuthUser, churchId: string, branchId: string) {
    await this.assertModuleEnabled(churchId);
    const ctx = await this.resolveRole(user, churchId);
    if (isMinistryCellsHubManager(ctx)) return ctx;
    void branchId;
    throw new ForbiddenException(
      'Only church admin or pastor can remove a cell Assistant or Secretary. Ask your pastor to remove this deputy.',
    );
  }
}
