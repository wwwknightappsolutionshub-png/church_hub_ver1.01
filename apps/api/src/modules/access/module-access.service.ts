import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  DELEGABLE_DASHBOARD_MODULES,
  parseTenantModulesFromSettings,
  hasWsfOrgMinisterRole,
  isWsfOperationsRole,
  LEGACY_PROVINCIAL_LEADER_ROLE,
  shouldDefaultToWsfCommandCentre,
} from '@church-hub/shared-types';
import { ModuleRef } from '@nestjs/core';
import { MemberRoleType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.module';
import { MemberStatus } from '@prisma/client';
import {
  CHURCH_STAFF_USER_ROLES,
  ESTABLISHMENT_MANAGER_MEMBER_ROLES,
  ESTABLISHMENT_MANAGER_UNIT_NAMES,
  ESTABLISHMENT_VIEW_ONLY_UNIT_NAMES,
  ESTABLISHMENT_WORKER_UNIT_NAMES,
  FOLLOW_UP_ACCESS_UNIT_NAMES,
  FOLLOW_UP_MEMBER_ROLES,
  PROFILE_ACCESS_ROLES,
  PROFILE_ACCESS_STATUSES,
  SERVICE_UNIT_HUB_STATUSES,
  YOUTH_MEMBER_ROLES,
  COMMUNITY_MEMBER_STATUSES,
} from './access.constants';
import {
  ALL_PLATFORM_PERMISSION_KEYS,
  toPermissionKey,
  type PlatformPermissionKey,
} from '../platform/platform-permissions.catalog';
import { isUnitDeputyRole } from '../service-units/service-unit-leader-roles';
import { splitOversightUnits } from './oversight-units';
import { canViewChopAttendanceAnalytics } from '../membership/chop-attendance-authz';
import type { ModuleGrantsService } from './module-grants.service';

const CHOP_MODULE_KEY = '/dashboard/chop-attendance';
import { WorkforceReportingAssignmentsService } from './workforce-reporting-assignments.service';
import {
  ESTABLISHMENT_ACCESS_NONE,
  establishmentAccessFromMode,
  type EstablishmentAccess,
} from './establishment-access.types';

export interface UserMemberContext {
  userId: string;
  churchId: string;
  memberId: string | null;
  memberStatus: MemberStatus | null;
  userRoles: string[];
  memberRoles: MemberRoleType[];
  unitMembershipIds: string[];
  unitAdminUnitIds: string[];
  /** Units where the member is Assistant or Secretary (not Unit Admin). */
  unitDeputyUnitIds: string[];
  unitLeaderUnitIds: string[];
  /** Follow-up / Harvesters units where this member is primary unit leader (volunteer managers). */
  establishmentLeaderUnitIds: string[];
}

@Injectable()
export class ModuleAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workforceReportingAssignments: WorkforceReportingAssignmentsService,
    private readonly moduleRef: ModuleRef,
  ) {}

  /**
   * Church-wide module flags apply to every role, including pastors.
   * Unknown dashboard keys are not tenant-gated.
   */
  async isTenantModuleEnabledForDashboard(churchId: string, dashboardKey: string): Promise<boolean> {
    const tenantModuleId = DELEGABLE_DASHBOARD_MODULES.find((row) => row.key === dashboardKey)?.tenantModuleId;
    if (!tenantModuleId) return true;
    const church = await this.prisma.church.findFirst({
      where: { id: churchId },
      select: { settings: true },
    });
    if (!church) return false;
    return parseTenantModulesFromSettings(church.settings)[tenantModuleId] !== false;
  }

  /** Prayer vs testimony for shared community-hub post routes. Missing posts return null. */
  async communityHubPostType(churchId: string, postId: string): Promise<string | null> {
    const post = await this.prisma.communityHubPost.findFirst({
      where: { id: postId, churchId },
      select: { type: true },
    });
    return post?.type ?? null;
  }

  /** Lazy lookup avoids circular import with ModuleGrantsService at module load time. */
  private moduleGrantsService(): ModuleGrantsService | undefined {
    const { ModuleGrantsService: GrantsCtor } =
      require('./module-grants.service') as typeof import('./module-grants.service');
    return this.moduleRef.get(GrantsCtor, { strict: false });
  }

  async resolveContext(userId: string, churchId: string): Promise<UserMemberContext | null> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, churchId, isActive: true },
      include: {
        roles: { include: { role: true } },
        member: {
          include: {
            serviceUnitMemberships: { select: { serviceUnitId: true } },
            serviceUnitLeaderships: {
              select: { serviceUnitId: true, isUnitAdmin: true, role: true },
            },
          },
        },
      },
    });
    if (!user) return null;

    const userRoles = user.roles.map((r) => r.role.name);
    const memberRoles = user.member?.roles ?? [];
    const memberStatus = user.member?.status ?? null;
    const unitMembershipIds =
      user.member?.serviceUnitMemberships.map((m) => m.serviceUnitId) ?? [];
    const leaderships = user.member?.serviceUnitLeaderships ?? [];
    const unitLeaderUnitIds = leaderships.map((l) => l.serviceUnitId);
    const unitAdminUnitIds = leaderships
      .filter((l) => l.isUnitAdmin)
      .map((l) => l.serviceUnitId);
    const unitDeputyUnitIds = leaderships
      .filter((l) => !l.isUnitAdmin && isUnitDeputyRole(l.role))
      .map((l) => l.serviceUnitId);

    const establishmentLeaderUnitIds = await this.resolveEstablishmentLeaderUnitIds({
      churchId,
      memberId: user.member?.id ?? null,
    });

    return {
      userId,
      churchId,
      memberId: user.member?.id ?? null,
      memberStatus,
      userRoles,
      memberRoles,
      unitMembershipIds: [...new Set([...unitMembershipIds, ...unitLeaderUnitIds])],
      unitAdminUnitIds,
      unitDeputyUnitIds,
      unitLeaderUnitIds,
      establishmentLeaderUnitIds,
    };
  }

  /**
   * Service units (Follow-up, Harvesters) where the member is the primary unit leader —
   * not Assistant/Secretary. Used for Establishment volunteer manager nav.
   */
  async resolveEstablishmentLeaderUnitIds(
    ctx: Pick<UserMemberContext, 'churchId' | 'memberId'>,
  ): Promise<string[]> {
    if (!ctx.memberId) return [];
    const units = await this.prisma.serviceUnit.findMany({
      where: {
        churchId: ctx.churchId,
        isActive: true,
        name: { in: [...ESTABLISHMENT_MANAGER_UNIT_NAMES] },
        leaders: { some: { memberId: ctx.memberId } },
      },
      select: {
        id: true,
        leaders: {
          where: { memberId: ctx.memberId },
          select: { isUnitAdmin: true, role: true },
        },
      },
    });
    return units
      .filter((unit) => {
        const leadership = unit.leaders[0];
        return (
          !!leadership &&
          (leadership.isUnitAdmin || !isUnitDeputyRole(leadership.role))
        );
      })
      .map((unit) => unit.id);
  }

  canAccessMyProfile(ctx: UserMemberContext): boolean {
    if (this.isChurchStaff(ctx)) return true;
    if (!ctx.memberId || !ctx.memberStatus) return false;
    if (ctx.memberStatus === 'VISITOR') return false;
    if (
      PROFILE_ACCESS_STATUSES.includes(
        ctx.memberStatus as (typeof PROFILE_ACCESS_STATUSES)[number],
      )
    ) {
      return true;
    }
    return ctx.memberRoles.some((r) =>
      PROFILE_ACCESS_ROLES.includes(r as (typeof PROFILE_ACCESS_ROLES)[number]),
    );
  }

  /** Church admin, pastor, or department unit leader/admin. */
  canAccessDepartmentTools(ctx: UserMemberContext): boolean {
    if (this.isChurchStaff(ctx)) return true;
    if (ctx.memberRoles.includes('ADMIN')) return true;
    return ctx.unitLeaderUnitIds.length > 0;
  }

  canAccessServiceUnitHub(ctx: UserMemberContext): boolean {
    if (this.isChurchStaff(ctx)) return true;
    if (!ctx.memberId || !ctx.memberStatus) return false;
    if (
      ctx.unitMembershipIds.length > 0 ||
      ctx.unitAdminUnitIds.length > 0 ||
      ctx.unitDeputyUnitIds.length > 0
    ) {
      return true;
    }
    if (ctx.memberStatus === 'VISITOR') return false;
    return SERVICE_UNIT_HUB_STATUSES.includes(
      ctx.memberStatus as (typeof SERVICE_UNIT_HUB_STATUSES)[number],
    );
  }

  isChurchStaff(ctx: UserMemberContext): boolean {
    return ctx.userRoles.some((r) =>
      CHURCH_STAFF_USER_ROLES.includes(r as (typeof CHURCH_STAFF_USER_ROLES)[number]),
    );
  }

  async canAccessFollowUp(ctx: UserMemberContext): Promise<boolean> {
    const access = await this.resolveEstablishmentAccess(ctx);
    return access.mode !== 'none';
  }

  /**
   * Establishment access matrix (Phase 2):
   * - manager: Admin/Pastor, Follow-up Unit Leader, Harvesters Unit Leader
   * - worker: Follow-up / Harvesters / WFS members (assigned-only mutate)
   * - viewOnly: Prayer Squad
   * - wsfLeader: cell branch leaders — read-only, WSF-scoped contacts
   * - none: e.g. UserRole LEADER with no relevant unit
   */
  async resolveEstablishmentAccess(ctx: UserMemberContext): Promise<EstablishmentAccess> {
    const wsfBranchIds = await this.listWsfBranchIdsForUser(ctx);

    if (this.isChurchStaff(ctx)) {
      return establishmentAccessFromMode('manager', wsfBranchIds);
    }

    if (
      ctx.memberRoles.some((r) =>
        ESTABLISHMENT_MANAGER_MEMBER_ROLES.includes(
          r as (typeof ESTABLISHMENT_MANAGER_MEMBER_ROLES)[number],
        ),
      )
    ) {
      return establishmentAccessFromMode('manager', wsfBranchIds);
    }

    const unitFlags = ctx.memberId
      ? await this.resolveEstablishmentUnitFlags(ctx)
      : {
          isManagerUnitLeader: false,
          isWorkerUnit: false,
          isViewOnlyUnit: false,
        };

    if (unitFlags.isManagerUnitLeader) {
      return establishmentAccessFromMode('manager', wsfBranchIds);
    }

    if (unitFlags.isWorkerUnit) {
      return establishmentAccessFromMode('worker');
    }

    if (
      ctx.memberRoles.some((r) =>
        FOLLOW_UP_MEMBER_ROLES.includes(r as (typeof FOLLOW_UP_MEMBER_ROLES)[number]),
      )
    ) {
      // EVANGELIST (and similar) without manager unit leadership → worker
      return establishmentAccessFromMode('worker');
    }

    if (unitFlags.isViewOnlyUnit) {
      return establishmentAccessFromMode('viewOnly');
    }

    if (wsfBranchIds.length > 0) {
      return establishmentAccessFromMode('wsfLeader', wsfBranchIds);
    }

    return ESTABLISHMENT_ACCESS_NONE;
  }

  private async resolveEstablishmentUnitFlags(ctx: UserMemberContext) {
    const units = await this.prisma.serviceUnit.findMany({
      where: {
        churchId: ctx.churchId,
        name: { in: [...FOLLOW_UP_ACCESS_UNIT_NAMES] },
        OR: [
          { members: { some: { memberId: ctx.memberId! } } },
          { leaders: { some: { memberId: ctx.memberId! } } },
        ],
      },
      select: {
        id: true,
        name: true,
        leaders: {
          where: { memberId: ctx.memberId! },
          select: { isUnitAdmin: true, role: true },
        },
      },
    });

    let isManagerUnitLeader = false;
    let isWorkerUnit = false;
    let isViewOnlyUnit = false;

    for (const unit of units) {
      const name = unit.name;
      const isManagerUnit = ESTABLISHMENT_MANAGER_UNIT_NAMES.includes(
        name as (typeof ESTABLISHMENT_MANAGER_UNIT_NAMES)[number],
      );
      const isWorkerName = ESTABLISHMENT_WORKER_UNIT_NAMES.includes(
        name as (typeof ESTABLISHMENT_WORKER_UNIT_NAMES)[number],
      );
      const isViewOnlyName = ESTABLISHMENT_VIEW_ONLY_UNIT_NAMES.includes(
        name as (typeof ESTABLISHMENT_VIEW_ONLY_UNIT_NAMES)[number],
      );

      const leadership = unit.leaders[0];
      const isPrimaryLeader =
        !!leadership &&
        (leadership.isUnitAdmin || !isUnitDeputyRole(leadership.role));

      if (isManagerUnit && isPrimaryLeader) {
        isManagerUnitLeader = true;
      }
      if (isWorkerName) {
        isWorkerUnit = true;
      }
      if (isViewOnlyName) {
        isViewOnlyUnit = true;
      }
    }

    return { isManagerUnitLeader, isWorkerUnit, isViewOnlyUnit };
  }

  /** WSF cell branches this user leads (primary or deputy). */
  async listWsfBranchIdsForUser(ctx: UserMemberContext): Promise<string[]> {
    const [led, deputy] = await Promise.all([
      this.prisma.cellBranch.findMany({
        where: { churchId: ctx.churchId, leaderUserId: ctx.userId },
        select: { id: true },
      }),
      this.prisma.cellLeadershipDeputy.findMany({
        where: {
          churchId: ctx.churchId,
          userId: ctx.userId,
          branchId: { not: null },
        },
        select: { branchId: true },
      }),
    ]);
    return [
      ...new Set([
        ...led.map((b) => b.id),
        ...deputy.map((d) => d.branchId!).filter(Boolean),
      ]),
    ];
  }

  /**
   * Prisma where-clause fragment for Establishment list/get scoping.
   * Returns null when the caller may see all church contacts (manager).
   * Returns `{ id: 'impossible' }` style empty when mode is none (caller should 403 first).
   */
  buildEstablishmentListScope(
    access: EstablishmentAccess,
    userId: string,
  ): Record<string, unknown> | null {
    switch (access.mode) {
      case 'manager':
        return null;
      case 'worker':
        return { assignedToId: userId };
      case 'viewOnly':
        return { assignedToId: { not: null } };
      case 'wsfLeader':
        if (!access.wsfBranchIds.length) {
          return { id: '__no_wsf_scope__' };
        }
        return { wsfCellBranchId: { in: access.wsfBranchIds } };
      case 'none':
      default:
        return { id: '__no_establishment_access__' };
    }
  }

  canViewEstablishmentRecord(
    access: EstablishmentAccess,
    userId: string,
    row: { assignedToId: string | null; wsfCellBranchId?: string | null },
  ): boolean {
    switch (access.mode) {
      case 'manager':
        return true;
      case 'worker':
        return row.assignedToId === userId;
      case 'viewOnly':
        return row.assignedToId != null;
      case 'wsfLeader':
        return (
          !!row.wsfCellBranchId && access.wsfBranchIds.includes(row.wsfCellBranchId)
        );
      default:
        return false;
    }
  }

  canMutateEstablishmentRecord(
    access: EstablishmentAccess,
    userId: string,
    row: { assignedToId: string | null },
  ): boolean {
    if (!access.canMutate) return false;
    if (access.mode === 'manager') return true;
    if (access.mode === 'worker') return row.assignedToId === userId;
    return false;
  }

  async getEstablishmentAccessForUser(
    userId: string,
    churchId: string,
  ): Promise<EstablishmentAccess> {
    const ctx = await this.resolveContext(userId, churchId);
    if (!ctx) return ESTABLISHMENT_ACCESS_NONE;
    return this.resolveEstablishmentAccess(ctx);
  }

  async canViewServiceUnit(ctx: UserMemberContext, serviceUnitId: string): Promise<boolean> {
    if (this.isChurchStaff(ctx)) return true;
    return ctx.unitMembershipIds.includes(serviceUnitId);
  }

  /**
   * Operate the unit (members, meetings, attendance, etc.).
   * Includes volunteer Unit Admin and Assistant/Secretary deputies.
   */
  canManageServiceUnit(ctx: UserMemberContext, serviceUnitId: string): boolean {
    if (this.isChurchStaff(ctx)) return true;
    return (
      ctx.unitAdminUnitIds.includes(serviceUnitId) ||
      ctx.unitDeputyUnitIds.includes(serviceUnitId)
    );
  }

  /** Church staff or Unit Admin only — not Assistant/Secretary. */
  canManageUnitLeaders(ctx: UserMemberContext, serviceUnitId: string): boolean {
    if (this.isChurchStaff(ctx)) return true;
    return ctx.unitAdminUnitIds.includes(serviceUnitId);
  }

  /** Assign volunteer Unit Admin (isUnitAdmin) — church ADMIN/PASTOR only. */
  canAssignUnitAdmin(ctx: UserMemberContext): boolean {
    return this.isChurchStaff(ctx);
  }

  /** Assign Assistant/Secretary — church staff or Unit Admin of this unit. */
  canAssignUnitDeputies(ctx: UserMemberContext, serviceUnitId: string): boolean {
    return this.canManageUnitLeaders(ctx, serviceUnitId);
  }

  canManageStaff(ctx: UserMemberContext): boolean {
    return ctx.userRoles.some((r) => r === 'PASTOR' || r === 'ADMIN');
  }

  /** PASTOR user role only. */
  async canAccessSermonNote(ctx: UserMemberContext): Promise<boolean> {
    return ctx.userRoles.includes('PASTOR');
  }

  /**
   * Ministry/Cells: church staff, provincial leaders (incl. province deputies),
   * and cell branch ministers / Assistants / Secretaries.
   */
  async canAccessMinistryCells(ctx: UserMemberContext): Promise<boolean> {
    if (this.isChurchStaff(ctx)) return true;
    if (isWsfOperationsRole(ctx.userRoles)) return true;
    if (hasWsfOrgMinisterRole(ctx.userRoles)) return true;
    if (ctx.userRoles.includes(LEGACY_PROVINCIAL_LEADER_ROLE)) {
      const province = await this.prisma.cellProvince.findFirst({
        where: { churchId: ctx.churchId, leaderUserId: ctx.userId },
        select: { id: true },
      });
      if (province) return true;
    }
    const provinceSeat = await this.prisma.cellProvince.findFirst({
      where: { churchId: ctx.churchId, leaderUserId: ctx.userId },
      select: { id: true },
    });
    if (provinceSeat) return true;
    const orgLead = await this.prisma.cellOrgUnit.findFirst({
      where: { churchId: ctx.churchId, leaderUserId: ctx.userId },
      select: { id: true },
    });
    if (orgLead) return true;
    const provinceDeputy = await this.prisma.cellLeadershipDeputy.findFirst({
      where: { churchId: ctx.churchId, userId: ctx.userId, scope: 'PROVINCE' },
      select: { id: true },
    });
    if (provinceDeputy) return true;
    return this.isCellBranchWorkspaceUser(ctx);
  }

  /**
   * Cell Minister / Assistant / Secretary only (not Admin/Pastor).
   * Used for post-login landing on the branch workspace.
   */
  /**
   * Units the user may see in the dashboard unit switcher (matches web `volunteerSwitchableUnitIds`).
   * Church staff: null (= all active tenant units). Volunteers: explicit id list (may be empty).
   */
  async resolveDashboardSwitcherUnitIds(ctx: UserMemberContext): Promise<string[] | null> {
    if (this.isChurchStaff(ctx)) return null;
    const oversight = await this.resolveOversightUnitIds(ctx);
    return [
      ...new Set([
        ...ctx.unitAdminUnitIds,
        ...ctx.unitDeputyUnitIds,
        ...oversight.workforceLeaderUnitIds,
        ...ctx.establishmentLeaderUnitIds,
        ...oversight.otherServiceUnitIds,
      ]),
    ];
  }

  /**
   * Unit switcher API + scoped unit list — not the same as Service Unit Hub nav.
   * WSF-only cell ministers use a client synthetic option and do not need this API.
   */
  async canUseDashboardUnitSwitcher(ctx: UserMemberContext): Promise<boolean> {
    if (this.isChurchStaff(ctx)) return true;
    const ids = await this.resolveDashboardSwitcherUnitIds(ctx);
    return (ids?.length ?? 0) > 0;
  }

  async resolveOversightUnitIds(ctx: Pick<UserMemberContext, 'churchId' | 'memberId'>): Promise<{
    workforceLeaderUnitIds: string[];
    otherServiceUnitIds: string[];
  }> {
    if (!ctx.memberId) {
      return { workforceLeaderUnitIds: [], otherServiceUnitIds: [] };
    }
    const [legacy, current] = await Promise.all([
      this.prisma.serviceUnit.findFirst({ where: { churchId: ctx.churchId, name: 'Elders Team' }, select: { id: true } }),
      this.prisma.serviceUnit.findFirst({ where: { churchId: ctx.churchId, name: 'Workforce' }, select: { id: true } }),
    ]);
    if (legacy && !current) {
      await this.prisma.serviceUnit.update({ where: { id: legacy.id }, data: { name: 'Workforce' } });
    }
    const units = await this.prisma.serviceUnit.findMany({
      where: {
        churchId: ctx.churchId,
        isActive: true,
        OR: [
          { members: { some: { memberId: ctx.memberId } } },
          { leaders: { some: { memberId: ctx.memberId } } },
        ],
      },
      select: {
        id: true,
        name: true,
        leaders: {
          where: { memberId: ctx.memberId },
          select: { isUnitAdmin: true, role: true },
        },
      },
    });
    return splitOversightUnits(
      units.map((unit) => ({
        id: unit.id,
        name: unit.name,
        isUnitAdmin: unit.leaders[0]?.isUnitAdmin ?? false,
        role: unit.leaders[0]?.role ?? null,
      })),
    );
  }

  async isCellBranchWorkspaceUser(ctx: UserMemberContext): Promise<boolean> {
    if (this.isChurchStaff(ctx)) return false;
    const roles = await this.userRoleNames(ctx.userId);
    if (roles.includes('CELL_MINISTER')) {
      const branchLeader = await this.prisma.cellBranch.findFirst({
        where: { churchId: ctx.churchId, leaderUserId: ctx.userId },
        select: { id: true },
      });
      if (branchLeader) return true;
      const branchDeputy = await this.prisma.cellLeadershipDeputy.findFirst({
        where: { churchId: ctx.churchId, userId: ctx.userId, scope: 'BRANCH' },
        select: { id: true },
      });
      if (branchDeputy) return true;
    }
    const branchLeader = await this.prisma.cellBranch.findFirst({
      where: { churchId: ctx.churchId, leaderUserId: ctx.userId },
      select: { id: true },
    });
    if (branchLeader) return true;
    const branchDeputy = await this.prisma.cellLeadershipDeputy.findFirst({
      where: { churchId: ctx.churchId, userId: ctx.userId, scope: 'BRANCH' },
      select: { id: true },
    });
    return !!branchDeputy;
  }

  async isProvincialPastor(ctx: UserMemberContext): Promise<boolean> {
    if (this.isChurchStaff(ctx)) return false;
    const province = await this.prisma.cellProvince.findFirst({
      where: { churchId: ctx.churchId, leaderUserId: ctx.userId },
      select: { id: true },
    });
    return !!province;
  }

  isWsfCommandCentreUser(ctx: UserMemberContext): boolean {
    return shouldDefaultToWsfCommandCentre({
      userRoles: ctx.userRoles,
      isChurchStaff: this.isChurchStaff(ctx),
    });
  }

  private async userRoleNames(userId: string): Promise<string[]> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, isActive: true },
      include: { roles: { include: { role: true } } },
    });
    return user?.roles.map((r) => r.role.name) ?? [];
  }

  private async resolvePlatformFlags(userId: string, roleNames: string[]) {
    const isPlatformAdmin = roleNames.includes('PLATFORM_ADMIN');
    if (isPlatformAdmin) {
      return {
        isPlatformAdmin: true,
        isPlatformOperator: true,
        platformPermissions: [...ALL_PLATFORM_PERMISSION_KEYS] as string[],
      };
    }

    const platformRoles = await this.prisma.userRole.findMany({
      where: { userId, role: { scope: 'PLATFORM' } },
      include: { role: { include: { permissions: true } } },
    });
    if (!platformRoles.length) {
      return {
        isPlatformAdmin: false,
        isPlatformOperator: false,
        platformPermissions: [] as string[],
      };
    }

    const keys = new Set<string>();
    for (const ur of platformRoles) {
      for (const p of ur.role.permissions) {
        keys.add(toPermissionKey(p.resource, p.action));
      }
    }
    return {
      isPlatformAdmin: false,
      isPlatformOperator: true,
      platformPermissions: [...keys].filter((k): k is PlatformPermissionKey =>
        ALL_PLATFORM_PERMISSION_KEYS.includes(k as PlatformPermissionKey),
      ),
    };
  }

  private platformAccessFlags(
    userRoles: string[],
    platformPermissions: string[],
    isPlatformAdmin: boolean,
  ) {
    return {
      isPlatformAdmin,
      isPlatformOperator: true,
      platformPermissions,
      canManageStaff: false,
      canAccessFollowUp: false,
      establishmentAccess: ESTABLISHMENT_ACCESS_NONE,
      canAccessServiceUnitHub: false,
      canAccessMyProfile: false,
      canAccessDepartmentTools: true,
      memberId: null,
      memberStatus: null,
      userRoles,
      memberRoles: [] as MemberRoleType[],
      isChurchStaff: false,
      canManageCommunications: false,
      canAccessSermonNote: false,
      canAccessMinistryCells: false,
      isCellBranchWorkspaceUser: false,
      isProvincialPastor: false,
      isWsfCommandCentreUser: false,
      unitMembershipIds: [] as string[],
      unitAdminUnitIds: [] as string[],
      unitDeputyUnitIds: [] as string[],
      unitLeaderUnitIds: [] as string[],
      establishmentLeaderUnitIds: [] as string[],
      workforceLeaderUnitIds: [] as string[],
      otherServiceUnitIds: [] as string[],
      workforceReportingUnitIds: [] as string[],
      canUseDashboardUnitSwitcher: false,
      canViewChopAttendanceAnalytics: false,
      canAccessChopAttendance: false,
      canReviewChopPool: false,
    };
  }

  async getAccessFlags(userId: string, churchId: string | null) {
    const roleNames = await this.userRoleNames(userId);
    const platform = await this.resolvePlatformFlags(userId, roleNames);
    if (platform.isPlatformOperator) {
      return this.platformAccessFlags(
        roleNames,
        platform.platformPermissions,
        platform.isPlatformAdmin,
      );
    }

    if (!churchId) {
      return {
        isPlatformAdmin: false,
        isPlatformOperator: false,
        platformPermissions: [] as string[],
        canManageStaff: false,
        canAccessFollowUp: false,
        establishmentAccess: ESTABLISHMENT_ACCESS_NONE,
        canAccessServiceUnitHub: false,
        canAccessMyProfile: false,
        canAccessDepartmentTools: false,
        memberId: null,
        memberStatus: null,
        userRoles: roleNames,
        memberRoles: [] as MemberRoleType[],
        isChurchStaff: false,
        canManageCommunications: false,
        canAccessSermonNote: false,
        canAccessMinistryCells: false,
        isCellBranchWorkspaceUser: false,
      isProvincialPastor: false,
        isWsfCommandCentreUser: false,
        unitMembershipIds: [] as string[],
        unitAdminUnitIds: [] as string[],
        unitDeputyUnitIds: [] as string[],
        unitLeaderUnitIds: [] as string[],
        establishmentLeaderUnitIds: [] as string[],
        workforceLeaderUnitIds: [] as string[],
        otherServiceUnitIds: [] as string[],
        workforceReportingUnitIds: [] as string[],
        canUseDashboardUnitSwitcher: false,
        canViewChopAttendanceAnalytics: false,
        canAccessChopAttendance: false,
        canReviewChopPool: false,
      };
    }

    const ctx = await this.resolveContext(userId, churchId);
    if (!ctx) {
      return {
        isPlatformAdmin: false,
        isPlatformOperator: false,
        platformPermissions: [] as string[],
        canManageStaff: false,
        canAccessFollowUp: false,
        establishmentAccess: ESTABLISHMENT_ACCESS_NONE,
        canAccessServiceUnitHub: false,
        canAccessMyProfile: false,
        canAccessDepartmentTools: false,
        memberId: null,
        memberStatus: null,
        userRoles: [] as string[],
        memberRoles: [] as MemberRoleType[],
        isChurchStaff: false,
        canManageCommunications: false,
        canAccessSermonNote: false,
        canAccessMinistryCells: false,
        isCellBranchWorkspaceUser: false,
      isProvincialPastor: false,
        isWsfCommandCentreUser: false,
        unitMembershipIds: [] as string[],
        unitAdminUnitIds: [] as string[],
        unitDeputyUnitIds: [] as string[],
        unitLeaderUnitIds: [] as string[],
        establishmentLeaderUnitIds: [] as string[],
        workforceLeaderUnitIds: [] as string[],
        otherServiceUnitIds: [] as string[],
        workforceReportingUnitIds: [] as string[],
        canUseDashboardUnitSwitcher: false,
        canViewChopAttendanceAnalytics: false,
        canAccessChopAttendance: false,
        canReviewChopPool: false,
      };
    }

  const establishmentAccess = await this.resolveEstablishmentAccess(ctx);
    const isCellBranchWorkspaceUser = await this.isCellBranchWorkspaceUser(ctx);
    const canUseDashboardUnitSwitcher = await this.canUseDashboardUnitSwitcher(ctx);
    const oversightUnits = await this.resolveOversightUnitIds(ctx);
    const workforceReportingUnitIds =
      ctx.memberId && oversightUnits.workforceLeaderUnitIds.length > 0
        ? await this.workforceReportingAssignments.reportingUnitIds(ctx.churchId, ctx.memberId)
        : [];
    const chopAnalytics = await canViewChopAttendanceAnalytics(this.prisma, userId, churchId);
    const canReviewChopPool = this.isChurchStaff(ctx);
    let canAccessChopAttendance =
      canReviewChopPool || this.canAccessCommunityHub(ctx);
    if (canAccessChopAttendance && !canReviewChopPool) {
      const grants = this.moduleGrantsService();
      if (grants) {
        const decision = await grants.decision(userId, churchId);
        if (decision.deny.includes(CHOP_MODULE_KEY)) {
          canAccessChopAttendance = false;
        }
      }
    }

    return {
      isPlatformAdmin: false,
      isPlatformOperator: false,
      platformPermissions: [] as string[],
      canManageStaff: this.canManageStaff(ctx),
      memberId: ctx.memberId,
      memberStatus: ctx.memberStatus,
      userRoles: ctx.userRoles,
      memberRoles: ctx.memberRoles,
      isChurchStaff: this.isChurchStaff(ctx),
      canManageCommunications: this.isChurchStaff(ctx),
      canAccessFollowUp: establishmentAccess.mode !== 'none',
      establishmentAccess,
      canAccessServiceUnitHub: this.canAccessServiceUnitHub(ctx),
      canUseDashboardUnitSwitcher,
      canAccessMyProfile: this.canAccessMyProfile(ctx),
      canAccessDepartmentTools: this.canAccessDepartmentTools(ctx),
      canAccessSermonNote: await this.canAccessSermonNote(ctx),
      canAccessMinistryCells: await this.canAccessMinistryCells(ctx),
      isCellBranchWorkspaceUser,
      isProvincialPastor: await this.isProvincialPastor(ctx),
      isWsfCommandCentreUser: this.isWsfCommandCentreUser(ctx),
      unitMembershipIds: ctx.unitMembershipIds,
      unitAdminUnitIds: ctx.unitAdminUnitIds,
      unitDeputyUnitIds: ctx.unitDeputyUnitIds,
      unitLeaderUnitIds: ctx.unitLeaderUnitIds,
      establishmentLeaderUnitIds: ctx.establishmentLeaderUnitIds,
      workforceLeaderUnitIds: oversightUnits.workforceLeaderUnitIds,
      otherServiceUnitIds: oversightUnits.otherServiceUnitIds,
      workforceReportingUnitIds,
      canViewChopAttendanceAnalytics: chopAnalytics,
      canAccessChopAttendance,
      canReviewChopPool,
    };
  }

  async assertFollowUpAccess(userId: string, churchId: string) {
    const ctx = await this.resolveContext(userId, churchId);
    if (!ctx || !(await this.canAccessFollowUp(ctx))) {
      return false;
    }
    return true;
  }

  /** Outreach stats / command centre parity with mobile “manager” outreach layout. */
  async canViewOutreachManagerInsights(userId: string, churchId: string): Promise<boolean> {
    const ctx = await this.resolveContext(userId, churchId);
    if (!ctx) return false;
    if (this.isChurchStaff(ctx)) return true;
    if (ctx.memberRoles.includes('EVANGELIST')) return true;
    const establishmentAccess = await this.resolveEstablishmentAccess(ctx);
    if (establishmentAccess.mode === 'manager' || establishmentAccess.mode === 'worker') {
      return true;
    }
    if (ctx.establishmentLeaderUnitIds.length > 0) return true;
    const oversight = await this.resolveOversightUnitIds(ctx);
    if (oversight.workforceLeaderUnitIds.length > 0) return true;
    if (ctx.memberId) {
      const reporting = await this.workforceReportingAssignments.reportingUnitIds(
        ctx.churchId,
        ctx.memberId,
      );
      if (reporting.length > 0) return true;
    }
    return false;
  }

  async assertOutreachManagerInsights(userId: string, churchId: string): Promise<void> {
    if (!(await this.canViewOutreachManagerInsights(userId, churchId))) {
      throw new ForbiddenException(
        'Outreach analytics are limited to evangelism, workforce, harvesters, and church leadership',
      );
    }
  }

  async assertServiceUnitView(userId: string, churchId: string, serviceUnitId: string) {
    const ctx = await this.resolveContext(userId, churchId);
    if (!ctx || !(await this.canViewServiceUnit(ctx, serviceUnitId))) {
      return false;
    }
    return true;
  }

  async assertServiceUnitHubAccess(userId: string, churchId: string) {
    const ctx = await this.resolveContext(userId, churchId);
    return !!ctx && this.canAccessServiceUnitHub(ctx);
  }

  async assertMyProfileAccess(userId: string, churchId: string) {
    const ctx = await this.resolveContext(userId, churchId);
    return !!ctx && this.canAccessMyProfile(ctx);
  }

  canAccessBusMinistry(ctx: UserMemberContext): boolean {
    if (this.isChurchStaff(ctx)) return true;
    if (this.canAccessServiceUnitHub(ctx)) return true;
    return ctx.memberRoles.some((r) =>
      (['DRIVER', 'LEADER', 'ADMIN'] as const).includes(r as 'DRIVER'),
    );
  }

  async assertBusMinistryAccess(userId: string, churchId: string) {
    const ctx = await this.resolveContext(userId, churchId);
    return !!ctx && this.canAccessBusMinistry(ctx);
  }

  canAccessYouth(ctx: UserMemberContext): boolean {
    if (this.isChurchStaff(ctx)) return true;
    return ctx.memberRoles.some((r) =>
      YOUTH_MEMBER_ROLES.includes(r as (typeof YOUTH_MEMBER_ROLES)[number]),
    );
  }

  async canAccessYouthExtended(ctx: UserMemberContext): Promise<boolean> {
    if (this.canAccessYouth(ctx)) return true;
    if (!ctx.memberId) return false;
    const inGroup = await this.prisma.youthGroupMember.findFirst({
      where: {
        memberId: ctx.memberId,
        youthGroup: { churchId: ctx.churchId, isActive: true },
      },
    });
    if (inGroup) return true;
    const parentLink = await this.prisma.parentGuardianLink.findFirst({
      where: {
        OR: [{ parentId: ctx.memberId }, { childId: ctx.memberId }],
        parent: { churchId: ctx.churchId },
      },
    });
    return !!parentLink;
  }

  canAccessCommunityHub(ctx: UserMemberContext): boolean {
    if (this.isChurchStaff(ctx)) return true;
    if (!ctx.memberId || !ctx.memberStatus) return false;
    if (ctx.memberStatus === 'VISITOR') return false;
    return COMMUNITY_MEMBER_STATUSES.includes(
      ctx.memberStatus as (typeof COMMUNITY_MEMBER_STATUSES)[number],
    );
  }

  canAccessCommunications(ctx: UserMemberContext): boolean {
    return this.canAccessCommunityHub(ctx);
  }

  async assertYouthAccess(userId: string, churchId: string) {
    const ctx = await this.resolveContext(userId, churchId);
    return !!ctx && (await this.canAccessYouthExtended(ctx));
  }

  async assertCommunityHubAccess(userId: string, churchId: string) {
    const ctx = await this.resolveContext(userId, churchId);
    return !!ctx && this.canAccessCommunityHub(ctx);
  }

  async assertCommunicationsAccess(userId: string, churchId: string) {
    const ctx = await this.resolveContext(userId, churchId);
    return !!ctx && this.canAccessCommunications(ctx);
  }
}
