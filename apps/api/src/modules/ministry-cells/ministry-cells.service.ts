import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  CellFormKind,
  CellIncidentSeverity,
  CellIncidentStatus,
  CellPrayerStatus,
  Prisma,
} from '@prisma/client';
import { parseOptionalFlexiblePhoneOrThrow } from '../../common/phone.util';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/current-user.decorator';
import { MembershipService } from '../membership/membership.service';
import { MembershipRegistryService } from '../membership/membership-registry.service';
import { CommunicationsQueueService } from '../communications/communications-queue.service';
import { EmailAdapter } from '../notifications/adapters/email.adapter';
import { SmsAdapter } from '../notifications/adapters/sms.adapter';
import { trySendWhatsApp } from '../notifications/try-send-whatsapp';
import { AuthService } from '../auth/auth.service';
import { AutomationEmailTemplatesService } from '../automation/automation-email-templates.service';
import { UploadsService } from '../uploads/uploads.service';
import {
  escapeHtml,
  findOneAdminAndOnePastor,
} from '../notifications/report-digest.util';
import {
  isExactHourDue,
  readOperationalEmailSchedules,
} from '../notifications/operational-email-schedule';
import {
  MinistryCellsAccessService,
  type MinistryCellsRole,
} from './ministry-cells-access.service';
import {
  cellBranchWhereForContext,
  hubScopeRole,
  isMinistryCellsHubLeader,
  isMinistryCellsHubManager,
  isMinistryCellsOrgConfigurator,
} from './cell-hub-scope.util';
import {
  ensureRollupCellFormKinds,
  ROLLUP_CELL_FORM_DEFINITIONS,
} from './cell-rollup-form-seed.util';
import {
  filterOrgUnitsForViewer,
  provinceIdByOrgUnitId,
} from './cell-org-viewer.util';
import { buildOrgMonthlyAttendanceRows } from './cell-org-attendance-analytics.util';
import {
  isCellDeputyRole,
  type CellDeputyRole,
} from './cell-leadership-deputies';
import { saturdayReportState } from './wsf-dashboard.util';
import {
  cellPostcodeMatchesCoverage,
  coverageKeyForCell,
  findMatchingProvinceId,
  normalizeCoveragePostcodes,
  requireCellPostcode,
} from './cell-province.util';
import type { AssignCellDeputyDto } from './dto/cell-deputy.dto';
import {
  assertCellMeetingSaturday,
  assertRollCallMeetingDateWindow,
  normalizeCellMeetingDateUtc,
} from './cell-meeting-date.util';
import type { UpsertCellRollCallInput } from './dto/cell-roll-call.dto';
import type { PokeCellMemberInput } from './dto/assign-cell-minister.dto';
import type { DeputyRemovalRequestInput } from './dto/deputy-removal-request.dto';
import { MemberPrivacyService } from '../member-privacy/member-privacy.service';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import {
  grantCellMinisterRole,
  resolveUserIdForCellMinisterMember,
  revokeRefreshTokensForUser,
  syncCellMinisterRoleForUser,
} from './cell-minister-role.util';
import { syncWsfOrgMinisterRolesForUser } from './cell-org-minister-role.util';
import {
  DISTRICT_LEADER_ASSIGNABLE_ROLE_NAMES,
  PROVINCIAL_LEADER_ASSIGNABLE_ROLE_NAMES,
  ZONAL_LEADER_ASSIGNABLE_ROLE_NAMES,
  signInUrl,
} from '@church-hub/shared-types';
import {
  assertDistrictLeaderEligible,
  assertProvincialLeaderEligible,
  assertZonalLeaderEligible,
} from './cell-org-leader-eligibility.util';

const branchInclude = {
  leader: { select: { id: true, firstName: true, lastName: true, email: true } },
  zoneOrgUnit: { select: { id: true, name: true, levelKey: true } },
  province: {
    select: {
      id: true,
      name: true,
      leaderUserId: true,
      leader: { select: { id: true, firstName: true, lastName: true, email: true } },
    },
  },
  _count: { select: { members: true, incidents: true } },
} satisfies Prisma.CellBranchInclude;

const branchListInclude = {
  ...branchInclude,
  members: {
    include: {
      member: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          status: true,
          family: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { joinedAt: 'asc' as const },
  },
} satisfies Prisma.CellBranchInclude;

@Injectable()
export class MinistryCellsService {
  private readonly logger = new Logger(MinistryCellsService.name);
  private readonly cellDigestSent = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MinistryCellsAccessService,
    private readonly membership: MembershipService,
    private readonly registry: MembershipRegistryService,
    private readonly commQueue: CommunicationsQueueService,
    private readonly email: EmailAdapter,
    private readonly sms: SmsAdapter,
    private readonly memberPrivacy: MemberPrivacyService,
    private readonly uploads: UploadsService,
    private readonly securityAudit: SecurityAuditService,
    private readonly auth: AuthService,
    private readonly emailTemplates: AutomationEmailTemplatesService,
  ) {}

  async getContext(user: AuthUser, churchId: string) {
    await this.access.assertModuleEnabled(churchId);
    const ctx = await this.access.resolveRole(user, churchId);
    if (ctx.role === 'none') {
      return {
        role: 'none' as const,
        leaderBranchId: null,
        leaderProvinceId: null,
        isDeputy: false,
        deputyRole: null,
        deputyBranchIds: [] as string[],
        deputyProvinceIds: [] as string[],
        leaderOrgUnitId: null,
        hubOrgRole: null,
        scopedZoneOrgUnitIds: [] as string[],
        orgHierarchyEnabled: false,
        isOrgAssistant: false,
        canManage: false,
        canAssignDeputies: false,
        canRemoveDeputies: false,
        canRequestDeputyRemoval: false,
        canViewAnalytics: false,
        canViewLeads: false,
        canViewOrgRollups: false,
        canViewReportPackages: false,
        canComposeReportPackages: false,
        canViewOrgStructure: false,
        canConfigureOrgLadder: false,
        canRunOrgSetupWizard: false,
        wsfSecretaryAssigned: false,
      };
    }
    const canManage = isMinistryCellsHubManager(ctx);
    const wsfSecretaryAssigned =
      (await this.prisma.user.count({
        where: {
          churchId,
          isActive: true,
          roles: { some: { role: { name: 'WSF_ADMIN' } } },
        },
      })) > 0;
    const canConfigureOrg = isMinistryCellsOrgConfigurator(ctx);
    const isHubLeader = isMinistryCellsHubLeader(ctx);
    const scopeRole = hubScopeRole(ctx);
    const canViewOrgStructure =
      canManage ||
      (ctx.orgHierarchyEnabled &&
        ((scopeRole === 'provincialLeader' && !ctx.isDeputy && !ctx.isOrgAssistant) ||
          scopeRole === 'districtLeader' ||
          scopeRole === 'zonalLeader' ||
          (scopeRole === 'provincialLeader' && ctx.isOrgAssistant)));
    return {
      role: ctx.role,
      leaderBranchId: ctx.leaderBranchId,
      leaderProvinceId: ctx.leaderProvinceId,
      leaderOrgUnitId: ctx.leaderOrgUnitId,
      hubOrgRole: ctx.hubOrgRole,
      scopedZoneOrgUnitIds: ctx.scopedZoneOrgUnitIds,
      orgHierarchyEnabled: ctx.orgHierarchyEnabled,
      isDeputy: ctx.isDeputy,
      isOrgAssistant: ctx.isOrgAssistant,
      deputyRole: ctx.deputyRole,
      deputyBranchIds: ctx.deputyBranchIds,
      deputyProvinceIds: ctx.deputyProvinceIds,
      canManage,
      /** Branch cell roles (minister / assistant / secretary) and hub staff/province primary. */
      canAssignDeputies:
        canManage ||
        (ctx.role === 'cellLeader' && !ctx.isDeputy && !!ctx.leaderBranchId) ||
        (!ctx.isDeputy && scopeRole === 'provincialLeader'),
      canRequestDeputyRemoval:
        ctx.role === 'cellLeader' &&
        !ctx.isDeputy &&
        !!ctx.leaderBranchId &&
        !canManage,
      /** Hub analytics only — cell workspace users stay on their branch. */
      canViewAnalytics: isHubLeader,
      canViewLeads:
        !ctx.isDeputy &&
        !ctx.isOrgAssistant &&
        (scopeRole === 'admin' ||
          scopeRole === 'pastor' ||
          scopeRole === 'provincialLeader' ||
          (ctx.orgHierarchyEnabled &&
            (scopeRole === 'zonalLeader' || scopeRole === 'districtLeader'))),
      canViewOrgRollups: isHubLeader && ctx.orgHierarchyEnabled,
      canViewReportPackages: isHubLeader && ctx.orgHierarchyEnabled,
      canComposeReportPackages:
        ctx.orgHierarchyEnabled &&
        !ctx.isDeputy &&
        (canManage ||
          scopeRole === 'zonalLeader' ||
          scopeRole === 'districtLeader' ||
          scopeRole === 'provincialLeader' ||
          ctx.isOrgAssistant),
      canRemoveDeputies: canManage,
      canViewOrgStructure,
      canConfigureOrgLadder: canConfigureOrg,
      canRunOrgSetupWizard: canConfigureOrg && !ctx.orgHierarchyEnabled,
      wsfSecretaryAssigned,
    };
  }

  private async wsfBranch(user: AuthUser, churchId: string) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (ctx.role !== 'cellLeader') {
      throw new ForbiddenException('The WSF dashboard is limited to this cell’s minister, assistant, and secretary');
    }
    const branchId = ctx.leaderBranchId ?? ctx.deputyBranchIds[0] ?? null;
    if (!branchId) throw new NotFoundException('Cell not found');
    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      select: { id: true, name: true, leaderUserId: true },
    });
    if (!branch) throw new NotFoundException('Cell not found');
    return { ctx, branch };
  }

  async getWsfDashboard(user: AuthUser, churchId: string) {
    const { ctx, branch } = await this.wsfBranch(user, churchId);
    const [memberCount, latest, reports, teaching] = await Promise.all([
      this.prisma.cellBranchMember.count({ where: { churchId, branchId: branch.id } }),
      this.prisma.cellAttendance.findFirst({
        where: { churchId, branchId: branch.id },
        orderBy: { weekStart: 'desc' },
        select: { presentCount: true, weekStart: true },
      }),
      this.prisma.cellReport.findMany({
        where: { churchId, branchId: branch.id, form: { kind: 'WEEKLY_REPORT' } },
        orderBy: { submittedAt: 'desc' },
        take: 12,
        select: { submittedAt: true },
      }),
      this.prisma.cellTeachingResource.findMany({
        where: { churchId, branchId: null },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
        select: { id: true, title: true, description: true, fileUrl: true, content: true, branchId: true },
      }),
    ]);
    return {
      branchId: branch.id,
      branchName: branch.name,
      canAssignLeaders: !ctx.isDeputy && branch.leaderUserId === user.userId,
      memberCount,
      lastAttendance: latest
        ? { presentCount: latest.presentCount, weekStart: latest.weekStart.toISOString() }
        : null,
      saturdayReport: saturdayReportState(
        new Date(),
        reports.map((report) => report.submittedAt),
      ),
      teaching,
    };
  }

  async searchWsfMembers(user: AuthUser, churchId: string, search: string) {
    const { branch } = await this.wsfBranch(user, churchId);
    const q = search.trim();
    if (q.length < 2) return [];
    const taken = await this.prisma.cellBranchMember.findMany({
      where: { churchId, NOT: { branchId: branch.id } },
      select: { memberId: true },
    });
    const rows = await this.prisma.member.findMany({
      where: {
        churchId,
        deletedAt: null,
        ...(taken.length ? { id: { notIn: taken.map((row) => row.memberId) } } : {}),
        OR: [
          { firstName: { contains: q, mode: 'insensitive' } },
          { lastName: { contains: q, mode: 'insensitive' } },
          { zip: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: { id: true, firstName: true, lastName: true, zip: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 20,
    });
    return rows.map((row) => ({
      id: row.id,
      name: `${row.firstName} ${row.lastName}`.trim(),
      postcode: row.zip ?? '',
    }));
  }

  async submitIncident(
    user: AuthUser,
    churchId: string,
    branchId: string,
    body: {
      kind: 'EVENT' | 'WELFARE';
      title: string;
      description: string;
      severity?: CellIncidentSeverity;
    },
  ) {
    await this.access.assertBranchAccess(user, churchId, branchId);
    const severity: CellIncidentSeverity =
      body.kind === 'WELFARE' ? (body.severity ?? 'MEDIUM') : 'MEDIUM';
    if (body.kind === 'WELFARE' && !body.severity) {
      throw new BadRequestException('Priority is required for welfare requests');
    }
    const created = await this.prisma.cellIncident.create({
      data: {
        churchId,
        branchId,
        kind: body.kind,
        title: body.title,
        description: body.description,
        severity,
        reportedByUserId: user.userId,
      },
      select: {
        id: true,
        kind: true,
        title: true,
        severity: true,
        status: true,
        createdAt: true,
      },
    });
    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_INCIDENT_REPORTED',
      targetType: 'CellBranch',
      targetId: branchId,
      metadata: { incidentId: created.id, kind: body.kind, severity },
    });
    return created;
  }

  async uploadCellTeaching(user: AuthUser, churchId: string, file: Express.Multer.File) {
    await this.access.assertLeadership(user, churchId);
    if (!file?.buffer?.length) throw new BadRequestException('Choose a PDF outline');
    const saved = await this.uploads.saveCellOutline(churchId, 'church-wide', file);
    const title = (file.originalname || 'Teaching outline').replace(/\.pdf$/i, '').slice(0, 160);
    return this.prisma.cellTeachingResource.create({
      data: {
        churchId,
        title,
        fileUrl: saved.url,
        description: 'Church-wide teaching outline',
      },
      select: { id: true, title: true, fileUrl: true, branchId: true },
    });
  }

  private branchWhere(
    churchId: string,
    ctx: import('./ministry-cells-access.service').MinistryCellsResolved,
  ) {
    return cellBranchWhereForContext(churchId, ctx);
  }

  async listBranches(user: AuthUser, churchId: string) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    const branches = await this.prisma.cellBranch.findMany({
      where: this.branchWhere(churchId, ctx),
      include: branchListInclude,
      orderBy: { name: 'asc' },
    });
    const latestByBranch = await this.latestAttendanceByBranchIds(
      churchId,
      branches.map((b) => b.id),
    );
    const viewer = await this.memberPrivacy.resolveViewerFromDb(user, churchId);
    const rows = [];
    for (const b of branches) {
      const mapped = this.mapBranchListRow(b, latestByBranch.get(b.id) ?? null);
      const members = await this.memberPrivacy.projectMemberList(
        churchId,
        viewer,
        mapped.members as unknown as Record<string, unknown>[],
      );
      rows.push({ ...mapped, members });
    }
    return rows;
  }

  /**
   * Leadership roster of assigned cell leaders — no member PII payload.
   * Admin/Pastor only (full church). Provincial leaders get province-scoped rows.
   */
  async listCellMinisters(user: AuthUser, churchId: string) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (!isMinistryCellsHubLeader(ctx)) {
      throw new ForbiddenException('Only church leadership can view the cell ministers roster');
    }

    const scopeRole = hubScopeRole(ctx);
    const scopedLeader =
      scopeRole === 'provincialLeader' ||
      scopeRole === 'districtLeader' ||
      scopeRole === 'zonalLeader';
    const where = scopedLeader
      ? this.branchWhere(churchId, ctx)
      : { churchId, leaderUserId: { not: null } };

    const branches = await this.prisma.cellBranch.findMany({
      where:
        scopeRole === 'provincialLeader'
          ? { ...where, leaderUserId: { not: null } }
          : where,
      select: {
        id: true,
        name: true,
        location: true,
        postcode: true,
        createdAt: true,
        leader: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { name: 'asc' },
    });

    const latestByBranch = await this.latestAttendanceByBranchIds(
      churchId,
      branches.map((b) => b.id),
    );

    return branches
      .filter((b) => b.leader)
      .map((b) => ({
        id: b.id,
        ministerName: `${b.leader!.firstName} ${b.leader!.lastName}`.trim(),
        cellName: b.name,
        createdAt: b.createdAt,
        postcode: b.postcode,
        location: b.location,
        latestAttendance: latestByBranch.get(b.id)
          ? {
              presentCount: latestByBranch.get(b.id)!.presentCount,
              weekStart: latestByBranch.get(b.id)!.weekStart,
            }
          : null,
      }))
      .sort((a, b) => a.ministerName.localeCompare(b.ministerName));
  }

  async listOrgMinisters(
    user: AuthUser,
    churchId: string,
    level: 'province' | 'district' | 'zone',
  ) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (!isMinistryCellsHubLeader(ctx)) {
      throw new ForbiddenException('Only church leadership can view org minister rosters');
    }

    const orgLevelKey =
      level === 'province' ? 'PROVINCE' : level === 'district' ? 'DISTRICT' : 'ZONE';

    const scopeRole = hubScopeRole(ctx);
    const rows: {
      id: string;
      ministerName: string;
      unitName: string;
      parentName: string | null;
      createdAt: Date;
      referencePostcode: string | null;
      leaderUserId: string;
      provinceId: string | null;
    }[] = [];

    const canSeeLegacyProvinceTable =
      scopeRole === 'admin' ||
      scopeRole === 'pastor' ||
      scopeRole === 'wsfAdmin' ||
      scopeRole === 'wsfLeadPastor' ||
      scopeRole === 'provincialLeader';

    if (level === 'province' && canSeeLegacyProvinceTable) {
      const provinces = await this.prisma.cellProvince.findMany({
        where: { churchId },
        select: {
          id: true,
          name: true,
          createdAt: true,
          leader: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { name: 'asc' },
      });
      for (const p of provinces) {
        if (scopeRole === 'provincialLeader' && ctx.leaderProvinceId !== p.id) continue;
        rows.push({
          id: p.id,
          ministerName: `${p.leader.firstName} ${p.leader.lastName}`.trim(),
          unitName: p.name,
          parentName: null,
          createdAt: p.createdAt,
          referencePostcode: null,
          leaderUserId: p.leader.id,
          provinceId: p.id,
        });
      }
    }

    if (ctx.orgHierarchyEnabled) {
      const orgSkeleton = await this.prisma.cellOrgUnit.findMany({
        where: { churchId },
        select: { id: true, parentId: true, cellProvinceId: true },
      });
      const provByUnit = provinceIdByOrgUnitId(orgSkeleton);

      type OrgMinisterUnitRow = {
        id: string;
        name: string;
        createdAt: Date;
        referencePostcode: string | null;
        parentId: string | null;
        cellProvinceId: string | null;
        leader: { id: string; firstName: string; lastName: string } | null;
        parent: { name: string; levelKey: string } | null;
      };

      const units = (await this.prisma.cellOrgUnit.findMany({
        where: {
          churchId,
          levelKey: orgLevelKey,
          leaderUserId: { not: null },
        },
        select: {
          id: true,
          name: true,
          createdAt: true,
          referencePostcode: true,
          parentId: true,
          cellProvinceId: true,
          leader: { select: { id: true, firstName: true, lastName: true } },
          parent: { select: { name: true, levelKey: true } },
        },
        orderBy: { name: 'asc' },
      })) as OrgMinisterUnitRow[];

      const visible = filterOrgUnitsForViewer<OrgMinisterUnitRow>(ctx, units, provByUnit);

      for (const u of visible) {
        if (!u.leader) continue;
        const ministerName = `${u.leader.firstName} ${u.leader.lastName}`.trim();
        if (level === 'province' && u.cellProvinceId) {
          if (rows.some((r) => r.id === u.cellProvinceId)) continue;
        }
        rows.push({
          id: u.id,
          ministerName,
          unitName: u.name,
          parentName: u.parent?.name ?? null,
          createdAt: u.createdAt,
          referencePostcode: u.referencePostcode,
          leaderUserId: u.leader.id,
          provinceId: u.cellProvinceId,
        });
      }
    }

    return rows
      .sort((a, b) => a.ministerName.localeCompare(b.ministerName))
      .map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      }));
  }

  private async latestAttendanceByBranchIds(churchId: string, branchIds: string[]) {
    const latestByBranch = new Map<string, { presentCount: number; weekStart: Date }>();
    if (!branchIds.length) return latestByBranch;
    const attendanceRows = await this.prisma.cellAttendance.findMany({
      where: { churchId, branchId: { in: branchIds } },
      orderBy: { weekStart: 'desc' },
      select: { branchId: true, presentCount: true, weekStart: true },
    });
    for (const row of attendanceRows) {
      if (!latestByBranch.has(row.branchId)) {
        latestByBranch.set(row.branchId, {
          presentCount: row.presentCount,
          weekStart: row.weekStart,
        });
      }
    }
    return latestByBranch;
  }

  private mapBranchListRow(
    b: Prisma.CellBranchGetPayload<{ include: typeof branchListInclude }>,
    latestAttendance: { presentCount: number; weekStart: Date } | null = null,
  ) {
    return {
      id: b.id,
      name: b.name,
      location: b.location,
      postcode: b.postcode,
      provinceId: b.provinceId,
      zoneOrgUnitId: b.zoneOrgUnitId ?? null,
      province: b.province
        ? {
            id: b.province.id,
            name: b.province.name,
            leader: b.province.leader
              ? {
                  id: b.province.leader.id,
                  name: `${b.province.leader.firstName} ${b.province.leader.lastName}`.trim(),
                  email: b.province.leader.email,
                }
              : null,
          }
        : null,
      createdAt: b.createdAt,
      memberCount: b._count.members,
      incidentCount: b._count.incidents,
      latestAttendance,
      members: b.members.map((row) => ({
        id: row.member.id,
        firstName: row.member.firstName,
        lastName: row.member.lastName,
        name: `${row.member.firstName} ${row.member.lastName}`.trim(),
        email: row.member.email,
        phone: row.member.phone,
        status: row.member.status,
        family: row.member.family
          ? { id: row.member.family.id, name: row.member.family.name }
          : null,
        joinedAt: row.joinedAt,
      })),
      leader: b.leader
        ? {
            id: b.leader.id,
            name: `${b.leader.firstName} ${b.leader.lastName}`.trim(),
            email: b.leader.email,
          }
        : null,
    };
  }

  async createBranch(
    user: AuthUser,
    churchId: string,
    body: {
      name: string;
      location?: string;
      postcode: string;
      leaderUserId?: string;
    },
  ) {
    await this.access.assertLeadership(user, churchId);
    if (!body.name?.trim()) throw new BadRequestException('Branch name is required');
    if (body.leaderUserId) {
      throw new BadRequestException(
        'Create the cell shell first, then assign a minister with PATCH .../assign-minister.',
      );
    }
    const postcode = requireCellPostcode(body.postcode);
    const provinceId = await this.resolveProvinceIdForPostcode(churchId, postcode);
    const branch = await this.prisma.cellBranch.create({
      data: {
        churchId,
        name: body.name.trim(),
        location: body.location?.trim() || null,
        postcode,
        provinceId,
        leaderUserId: null,
      },
      include: branchInclude,
    });
    return branch;
  }

  async listUnassignedBranches(user: AuthUser, churchId: string) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (!isMinistryCellsHubLeader(ctx)) {
      throw new ForbiddenException('Not allowed to list unassigned cells');
    }
    const branchWhere: Prisma.CellBranchWhereInput = {
      ...this.branchWhere(churchId, ctx),
      leaderUserId: null,
    };
    const rows = await this.prisma.cellBranch.findMany({
      where: branchWhere,
      select: {
        id: true,
        name: true,
        location: true,
        postcode: true,
        province: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      location: r.location,
      postcode: r.postcode,
      provinceName: r.province?.name ?? null,
    }));
  }

  async assignBranchMinister(
    user: AuthUser,
    churchId: string,
    branchId: string,
    body: { leaderUserId?: string; memberId?: string },
  ) {
    await this.access.assertLeadership(user, churchId);
    const branch = await this.getBranchOrThrow(churchId, branchId);
    if (branch.leaderUserId) {
      throw new BadRequestException(
        'This cell already has a minister. Remove the current minister before reassigning.',
      );
    }
    let leaderUserId = body.leaderUserId;
    let assignedMemberId: string | undefined;
    if (body.memberId) {
      assignedMemberId = body.memberId;
      await this.assertMemberEligibleForCellLeadership(churchId, body.memberId);
      const linked = await resolveUserIdForCellMinisterMember(
        this.prisma,
        churchId,
        body.memberId,
      );
      leaderUserId = linked.userId;
    }
    if (!leaderUserId) {
      throw new BadRequestException('leaderUserId or memberId is required');
    }
    await this.assertLeaderAvailable(churchId, leaderUserId);
    const wrote = await this.prisma.cellBranch.updateMany({
      where: { id: branchId, churchId },
      data: { leaderUserId },
    });
    if (wrote.count !== 1) throw new NotFoundException('Branch not found');
    const updated = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      include: branchInclude,
    });
    if (!updated) throw new NotFoundException('Branch not found');

    await grantCellMinisterRole(this.prisma, leaderUserId);
    await this.sendCellMinisterWelcome(churchId, leaderUserId, updated.name);

    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_MINISTER_ASSIGNED',
      targetType: 'User',
      targetId: leaderUserId,
      metadata: {
        branchId,
        branchName: updated.name,
        ...(assignedMemberId ? { memberId: assignedMemberId } : {}),
      },
    });

    return updated;
  }

  async updateBranch(
    user: AuthUser,
    churchId: string,
    branchId: string,
    body: {
      name?: string;
      location?: string | null;
      postcode?: string;
      leaderUserId?: string | null;
      zoneOrgUnitId?: string | null;
    },
  ) {
    await this.access.assertLeadership(user, churchId);
    await this.getBranchOrThrow(churchId, branchId);
    if (body.leaderUserId) {
      await this.assertLeaderAvailable(churchId, body.leaderUserId, branchId);
    }

    const data: Prisma.CellBranchUncheckedUpdateInput = {};
    if (body.name !== undefined) data.name = body.name.trim();
    if (body.location !== undefined) data.location = body.location?.trim() || null;
    const prevLeader = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      select: { leaderUserId: true },
    });
    if (body.leaderUserId !== undefined) {
      if (body.leaderUserId) {
        await this.assertLeaderAvailable(churchId, body.leaderUserId, branchId);
      }
      data.leaderUserId = body.leaderUserId;
    }
    if (body.postcode !== undefined) {
      const postcode = requireCellPostcode(body.postcode);
      data.postcode = postcode;
      data.provinceId = await this.resolveProvinceIdForPostcode(churchId, postcode);
    }
    if (body.zoneOrgUnitId !== undefined) {
      if (body.zoneOrgUnitId) {
        const zone = await this.prisma.cellOrgUnit.findFirst({
          where: { id: body.zoneOrgUnitId, churchId, levelKey: 'ZONE' },
          select: { id: true },
        });
        if (!zone) throw new BadRequestException('Zone org unit not found');
        data.zoneOrgUnitId = body.zoneOrgUnitId;
      } else {
        data.zoneOrgUnitId = null;
      }
    }
    const wrote = await this.prisma.cellBranch.updateMany({
      where: { id: branchId, churchId },
      data,
    });
    if (wrote.count !== 1) throw new NotFoundException('Branch not found');
    const updated = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      include: branchInclude,
    });
    if (!updated) throw new NotFoundException('Branch not found');
    if (body.leaderUserId !== undefined) {
      const oldId = prevLeader?.leaderUserId ?? null;
      const newId = body.leaderUserId ?? null;
      if (newId) {
        await grantCellMinisterRole(this.prisma, newId);
        await this.sendCellMinisterWelcome(churchId, newId, updated.name);
        await this.securityAudit.append({
          churchId,
          actorId: user.userId,
          action: 'CELL_MINISTER_ASSIGNED',
          targetType: 'User',
          targetId: newId,
          metadata: { branchId, branchName: updated.name },
        });
      }
      if (oldId && oldId !== newId) {
        await syncCellMinisterRoleForUser(this.prisma, churchId, oldId);
        await revokeRefreshTokensForUser(this.prisma, oldId);
      }
    }
    return updated;
  }

  async deleteBranch(user: AuthUser, churchId: string, branchId: string) {
    await this.access.assertLeadership(user, churchId);
    await this.getBranchOrThrow(churchId, branchId);
    const deleted = await this.prisma.cellBranch.deleteMany({
      where: { id: branchId, churchId },
    });
    if (deleted.count !== 1) throw new NotFoundException('Cell branch not found');
    return { ok: true };
  }

  async getBranchDetail(user: AuthUser, churchId: string, branchId: string) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (ctx.role === 'cellLeader') {
      await this.access.assertBranchMinisterWrite(user, churchId, branchId);
    } else {
      await this.access.assertBranchAccess(user, churchId, branchId);
    }
    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      include: {
        ...branchInclude,
        members: {
          include: {
            member: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
                status: true,
                family: { select: { id: true, name: true } },
              },
            },
          },
          orderBy: { joinedAt: 'asc' },
        },
      },
    });
    if (!branch) throw new NotFoundException('Branch not found');

    const [latestAttendance, openIncidents, openPrayers] = await Promise.all([
      this.prisma.cellAttendance.findFirst({
        where: { branchId, churchId },
        orderBy: { weekStart: 'desc' },
      }),
      this.prisma.cellIncident.count({
        where: { branchId, churchId, status: { in: ['OPEN', 'REVIEWING'] } },
      }),
      this.prisma.cellPrayerRequest.count({
        where: { branchId, churchId, status: { in: ['OPEN', 'PRAYING'] } },
      }),
    ]);

    return {
      id: branch.id,
      name: branch.name,
      location: branch.location,
      postcode: branch.postcode,
      zoneOrgUnitId: branch.zoneOrgUnitId,
      zoneOrgUnit: branch.zoneOrgUnit
        ? { id: branch.zoneOrgUnit.id, name: branch.zoneOrgUnit.name }
        : null,
      provinceId: branch.provinceId,
      province: branch.province
        ? {
            id: branch.province.id,
            name: branch.province.name,
            leader: branch.province.leader
              ? {
                  id: branch.province.leader.id,
                  name: `${branch.province.leader.firstName} ${branch.province.leader.lastName}`.trim(),
                  email: branch.province.leader.email,
                }
              : null,
          }
        : null,
      createdAt: branch.createdAt,
      leader: branch.leader
        ? {
            id: branch.leader.id,
            name: `${branch.leader.firstName} ${branch.leader.lastName}`.trim(),
            email: branch.leader.email,
          }
        : null,
      deputies: await this.listDeputiesForScope(churchId, { branchId }),
      members: await this.projectBranchMembers(
        user,
        churchId,
        branch.members.map((m) => ({
          id: m.member.id,
          firstName: m.member.firstName,
          lastName: m.member.lastName,
          email: m.member.email,
          phone: m.member.phone,
          status: m.member.status,
          family: m.member.family
            ? { id: m.member.family.id, name: m.member.family.name }
            : null,
          joinedAt: m.joinedAt,
        })),
      ),
      memberCount: branch.members.length,
      latestAttendance,
      openIncidents,
      openPrayers,
    };
  }

  private async projectBranchMembers(
    user: AuthUser,
    churchId: string,
    members: Record<string, unknown>[],
  ) {
    const viewer = await this.memberPrivacy.resolveViewerFromDb(user, churchId);
    return this.memberPrivacy.projectMemberList(churchId, viewer, members);
  }

  async listBranchDeputies(user: AuthUser, churchId: string, branchId: string) {
    await this.access.assertBranchAccess(user, churchId, branchId);
    await this.getBranchOrThrow(churchId, branchId);
    return this.listDeputiesForScope(churchId, { branchId });
  }

  async listProvinceDeputies(user: AuthUser, churchId: string, provinceId: string) {
    await this.access.assertProvinceLeadership(user, churchId, provinceId);
    return this.listDeputiesForScope(churchId, { provinceId });
  }

  /** Active church users for Assistant/Secretary pickers — assigners only. */
  async listDeputyCandidates(
    user: AuthUser,
    churchId: string,
    scope: { branchId?: string; provinceId?: string },
  ) {
    await this.access.assertCanAssignDeputies(user, churchId, scope);
    if (scope.branchId) await this.getBranchOrThrow(churchId, scope.branchId);
    if (scope.provinceId) {
      const province = await this.prisma.cellProvince.findFirst({
        where: { id: scope.provinceId, churchId },
        select: { id: true },
      });
      if (!province) throw new NotFoundException('Province not found');
    }
    const excluded = await this.cellLeadershipExcludedUserIds(churchId, {});
    const users = await this.prisma.user.findMany({
      where: {
        churchId,
        isActive: true,
        ...(excluded.size > 0 ? { id: { notIn: [...excluded] } } : {}),
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
    return users.map((u) => ({
      id: u.id,
      name: `${u.firstName} ${u.lastName}`.trim(),
      email: u.email,
    }));
  }

  async assignBranchDeputy(
    user: AuthUser,
    churchId: string,
    branchId: string,
    body: AssignCellDeputyDto,
  ) {
    await this.access.assertCanAssignDeputies(user, churchId, { branchId });
    const branch = await this.getBranchOrThrow(churchId, branchId);
    return this.upsertDeputy(churchId, {
      scope: 'BRANCH',
      branchId,
      provinceId: null,
      role: body.role,
      body,
      primaryLeaderUserId: branch.leaderUserId,
    });
  }

  async assignProvinceDeputy(
    user: AuthUser,
    churchId: string,
    provinceId: string,
    body: AssignCellDeputyDto,
  ) {
    await this.access.assertCanAssignDeputies(user, churchId, { provinceId });
    const province = await this.prisma.cellProvince.findFirst({
      where: { id: provinceId, churchId },
      select: { id: true, leaderUserId: true },
    });
    if (!province) throw new NotFoundException('Province not found');
    return this.upsertDeputy(churchId, {
      scope: 'PROVINCE',
      branchId: null,
      provinceId,
      role: body.role,
      body,
      primaryLeaderUserId: province.leaderUserId,
    });
  }

  async requestBranchDeputyRemoval(
    user: AuthUser,
    churchId: string,
    branchId: string,
    deputyId: string,
    body: DeputyRemovalRequestInput,
  ) {
    const ctx = await this.access.resolveRole(user, churchId);
    if (isMinistryCellsHubManager(ctx)) {
      throw new BadRequestException(
        'Church staff can remove deputies directly; use Remove instead of requesting.',
      );
    }
    await this.access.assertBranchMinisterWrite(user, churchId, branchId);
    if (ctx.isDeputy) {
      throw new ForbiddenException('Only the primary cell minister can request deputy removal');
    }
    const row = await this.prisma.cellLeadershipDeputy.findFirst({
      where: { id: deputyId, churchId, branchId },
      include: {
        user: { select: { firstName: true, lastName: true, email: true } },
      },
    });
    if (!row) throw new NotFoundException('Deputy assignment not found');
    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      select: { name: true },
    });
    const deputyName = `${row.user.firstName} ${row.user.lastName}`.trim();
    const roleLabel = row.role === 'ASSISTANT' ? 'Assistant' : 'Secretary';
    const actor = await this.prisma.user.findFirst({
      where: { id: user.userId, churchId },
      select: { firstName: true, lastName: true, email: true },
    });
    const actorLabel = actor
      ? `${actor.firstName} ${actor.lastName}`.trim() || actor.email
      : user.email;
    const title = `Deputy removal requested: ${deputyName}`;
    const text = [
      actorLabel,
      `requested removal of ${roleLabel} ${deputyName} from cell “${branch?.name ?? 'branch'}”.`,
      body.reason?.trim() ? `Reason: ${body.reason.trim()}` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const recipients = await findOneAdminAndOnePastor(this.prisma, churchId);
    for (const recipient of recipients) {
      await this.prisma.notification.create({
        data: {
          churchId,
          userId: recipient.id,
          title,
          body: text.slice(0, 2000),
          type: 'GENERAL',
          data: {
            kind: 'CELL_DEPUTY_REMOVAL_REQUEST',
            branchId,
            deputyId,
            requestedByUserId: user.userId,
          },
        },
      });
    }

    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_DEPUTY_REMOVAL_REQUESTED',
      targetType: 'User',
      targetId: row.userId,
      metadata: { branchId, deputyId, role: row.role },
    });

    return { ok: true };
  }

  async removeBranchDeputy(
    user: AuthUser,
    churchId: string,
    branchId: string,
    deputyId: string,
  ) {
    await this.access.assertCanRemoveBranchDeputies(user, churchId, branchId);
    const existing = await this.prisma.cellLeadershipDeputy.findFirst({
      where: { id: deputyId, churchId, branchId },
      select: { userId: true },
    });
    const removed = await this.removeDeputy(churchId, deputyId, { branchId });
    if (existing) {
      await syncCellMinisterRoleForUser(this.prisma, churchId, existing.userId);
      await revokeRefreshTokensForUser(this.prisma, existing.userId);
    }
    return removed;
  }

  async removeProvinceDeputy(
    user: AuthUser,
    churchId: string,
    provinceId: string,
    deputyId: string,
  ) {
    await this.access.assertCanAssignDeputies(user, churchId, { provinceId });
    return this.removeDeputy(churchId, deputyId, { provinceId });
  }

  private async listDeputiesForScope(
    churchId: string,
    scope: { branchId?: string; provinceId?: string },
  ) {
    const rows = await this.prisma.cellLeadershipDeputy.findMany({
      where: {
        churchId,
        ...(scope.branchId
          ? { scope: 'BRANCH', branchId: scope.branchId }
          : { scope: 'PROVINCE', provinceId: scope.provinceId }),
      },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
      orderBy: { role: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      role: r.role as CellDeputyRole,
      assignedAt: r.assignedAt,
      user: {
        id: r.user.id,
        name: `${r.user.firstName} ${r.user.lastName}`.trim(),
        email: r.user.email,
      },
    }));
  }

  private async upsertDeputy(
    churchId: string,
    args: {
      scope: 'BRANCH' | 'PROVINCE';
      branchId: string | null;
      provinceId: string | null;
      role: CellDeputyRole;
      body: AssignCellDeputyDto;
      primaryLeaderUserId: string | null;
    },
  ) {
    if (!isCellDeputyRole(args.role)) {
      throw new BadRequestException('role must be ASSISTANT or SECRETARY');
    }
    const userId = await this.resolveDeputyUserId(churchId, args.body);
    if (args.primaryLeaderUserId && args.primaryLeaderUserId === userId) {
      throw new BadRequestException(
        'The primary leader cannot also be assigned as Assistant or Secretary',
      );
    }

    const existingSlot = await this.prisma.cellLeadershipDeputy.findFirst({
      where:
        args.scope === 'BRANCH'
          ? { churchId, branchId: args.branchId!, role: args.role }
          : { churchId, provinceId: args.provinceId!, role: args.role },
      select: { id: true, userId: true },
    });
    if (existingSlot && existingSlot.userId !== userId) {
      throw new BadRequestException(
        `This ${args.scope === 'BRANCH' ? 'cell' : 'province'} already has a ${
          args.role === 'ASSISTANT' ? 'Assistant' : 'Secretary'
        }. Remove them first.`,
      );
    }

    const existingUser = await this.prisma.cellLeadershipDeputy.findFirst({
      where: {
        churchId,
        userId,
        ...(args.scope === 'BRANCH'
          ? { branchId: args.branchId! }
          : { provinceId: args.provinceId! }),
      },
      select: { id: true, role: true },
    });
    if (existingUser && existingUser.role !== args.role) {
      throw new BadRequestException(
        'This person already holds the other deputy role for this scope. Remove them first.',
      );
    }

    const row = existingSlot
      ? await (async () => {
          const ok = await this.prisma.cellLeadershipDeputy.updateMany({
            where: { id: existingSlot.id, churchId },
            data: { userId, role: args.role },
          });
          if (ok.count !== 1) throw new NotFoundException('Deputy slot not found');
          return this.prisma.cellLeadershipDeputy.findFirstOrThrow({
            where: { id: existingSlot.id, churchId },
            include: {
              user: {
                select: { id: true, firstName: true, lastName: true, email: true },
              },
            },
          });
        })()
      : await this.prisma.cellLeadershipDeputy.create({
          data: {
            churchId,
            scope: args.scope,
            branchId: args.branchId,
            provinceId: args.provinceId,
            userId,
            role: args.role,
          },
          include: {
            user: {
              select: { id: true, firstName: true, lastName: true, email: true },
            },
          },
        });

    if (args.scope === 'BRANCH') {
      await grantCellMinisterRole(this.prisma, userId);
    }

    return {
      id: row.id,
      role: row.role as CellDeputyRole,
      assignedAt: row.assignedAt,
      user: {
        id: row.user.id,
        name: `${row.user.firstName} ${row.user.lastName}`.trim(),
        email: row.user.email,
      },
    };
  }

  private async removeDeputy(
    churchId: string,
    deputyId: string,
    scope: { branchId?: string; provinceId?: string },
  ) {
    const existing = await this.prisma.cellLeadershipDeputy.findFirst({
      where: {
        id: deputyId,
        churchId,
        ...(scope.branchId
          ? { branchId: scope.branchId }
          : { provinceId: scope.provinceId }),
      },
    });
    if (!existing) throw new NotFoundException('Deputy assignment not found');
    await this.prisma.cellLeadershipDeputy.deleteMany({
      where: { id: deputyId, churchId },
    });
    return { ok: true };
  }

  private async resolveDeputyUserId(
    churchId: string,
    body: AssignCellDeputyDto,
  ): Promise<string> {
    if (body.userId?.trim()) {
      const user = await this.prisma.user.findFirst({
        where: { id: body.userId.trim(), churchId, isActive: true },
        select: { id: true },
      });
      if (!user) throw new NotFoundException('User not found in this church');
      return user.id;
    }

    const email = body.email?.trim().toLowerCase();
    if (email) {
      const byEmail = await this.prisma.user.findFirst({
        where: { churchId, email, isActive: true },
        select: { id: true },
      });
      if (byEmail) return byEmail.id;
    }

    const firstName = body.firstName?.trim();
    const lastName = body.lastName?.trim();
    if (!firstName || !lastName) {
      throw new BadRequestException('Provide userId or first and last name');
    }

    // Prefer an existing member-linked user before creating a bare user account.
    if (email) {
      const member = await this.prisma.member.findFirst({
        where: { churchId, email },
        select: { userId: true, id: true },
      });
      if (member?.userId) return member.userId;
    }

    throw new BadRequestException(
      'Deputy must be an existing church user. Create their account first, then assign Assistant or Secretary.',
    );
  }

  async addMember(
    user: AuthUser,
    churchId: string,
    branchId: string,
    memberId: string,
  ) {
    await this.access.assertBranchMinisterWrite(user, churchId, branchId);
    await this.getBranchOrThrow(churchId, branchId);
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, churchId },
    });
    if (!member) throw new NotFoundException('Member not found');
    const existing = await this.prisma.cellBranchMember.findUnique({
      where: { churchId_memberId: { churchId, memberId } },
    });
    if (existing && existing.branchId !== branchId) {
      throw new BadRequestException('Member is already assigned to another cell branch');
    }
    if (existing) return existing;
    const row = await this.prisma.cellBranchMember.create({
      data: { churchId, branchId, memberId },
    });
    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_BRANCH_MEMBER_ADDED',
      targetType: 'CellBranch',
      targetId: branchId,
      metadata: { memberId },
    });
    return row;
  }

  /**
   * Create a new church member when search finds no match, then attach to this branch.
   * Accepts the global congregant editor payload and writes to the membership database.
   */
  async createMemberAndAdd(
    user: AuthUser,
    churchId: string,
    branchId: string,
    data: Record<string, unknown>,
  ) {
    await this.access.assertBranchMinisterWrite(user, churchId, branchId);
    await this.getBranchOrThrow(churchId, branchId);
    const viewer = await this.memberPrivacy.resolveViewerFromDb(user, churchId);
    const sanitized = this.memberPrivacy.sanitizeOpsMemberWritePayload(viewer, data);
    const firstName = String(sanitized.firstName ?? '').trim();
    const lastName = String(sanitized.lastName ?? '').trim();
    if (!firstName || !lastName) {
      throw new BadRequestException('First name and last name are required');
    }
    const created = await this.membership.createMember(churchId, {
      ...(sanitized as Parameters<MembershipService['createMember']>[1]),
      firstName,
      lastName,
      cellBranchId: branchId,
      startOnboarding: sanitized.startOnboarding === true,
      requireContactFields: sanitized.requireContactFields !== false,
    });
    const row = await this.prisma.cellBranchMember.findUnique({
      where: { churchId_memberId: { churchId, memberId: created.id } },
    });
    if (!row) {
      await this.addMember(user, churchId, branchId, created.id);
    }
    return this.memberPrivacy.projectMember(
      churchId,
      viewer,
      created as unknown as Record<string, unknown>,
    );
  }

  async getRegistryCatalog(user: AuthUser, churchId: string) {
    await this.access.assertCanAccess(user, churchId);
    return this.registry.getRegistryCatalog(churchId);
  }

  async removeMember(
    user: AuthUser,
    churchId: string,
    branchId: string,
    memberId: string,
  ) {
    await this.access.assertBranchMinisterWrite(user, churchId, branchId);
    const row = await this.prisma.cellBranchMember.findFirst({
      where: { churchId, branchId, memberId },
    });
    if (!row) throw new NotFoundException('Member not in this branch');
    await this.prisma.cellBranchMember.delete({ where: { id: row.id } });
    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_BRANCH_MEMBER_REMOVED',
      targetType: 'CellBranch',
      targetId: branchId,
      metadata: { memberId },
    });
    return { ok: true };
  }

  async listForms(user: AuthUser, churchId: string) {
    await this.access.assertCanAccess(user, churchId);
    await ensureRollupCellFormKinds(this.prisma, churchId);
    return this.prisma.cellFormDefinition.findMany({
      where: { churchId },
      orderBy: [{ kind: 'asc' }, { name: 'asc' }],
    });
  }

  async upsertForm(
    user: AuthUser,
    churchId: string,
    body: {
      id?: string;
      kind: CellFormKind;
      name: string;
      description?: string;
      fields?: unknown;
      isActive?: boolean;
    },
  ) {
    await this.access.assertLeadership(user, churchId);
    if (body.id) {
      const updated = await this.prisma.cellFormDefinition.updateMany({
        where: { id: body.id, churchId },
        data: {
          kind: body.kind,
          name: body.name.trim(),
          description: body.description?.trim() || null,
          fields: (body.fields ?? []) as Prisma.InputJsonValue,
          isActive: body.isActive,
        },
      });
      if (updated.count !== 1) throw new NotFoundException('Form not found');
      return this.prisma.cellFormDefinition.findFirstOrThrow({
        where: { id: body.id, churchId },
      });
    }
    return this.prisma.cellFormDefinition.create({
      data: {
        churchId,
        kind: body.kind,
        name: body.name.trim(),
        description: body.description?.trim() || null,
        fields: (body.fields ?? []) as Prisma.InputJsonValue,
        isActive: body.isActive ?? true,
      },
    });
  }

  async seedDefaultForms(user: AuthUser, churchId: string) {
    await this.access.assertLeadership(user, churchId);
    const existing = await this.prisma.cellFormDefinition.count({ where: { churchId } });
    if (existing > 0) {
      await ensureRollupCellFormKinds(this.prisma, churchId);
      return { seeded: false };
    }
    await this.prisma.cellFormDefinition.createMany({
      data: [
        {
          churchId,
          kind: 'WEEKLY_REPORT',
          name: 'Weekly Cell Report',
          description: 'Standard weekly meeting report',
          fields: [
            { key: 'meetingHeld', label: 'Meeting held?', type: 'boolean' },
            { key: 'attendance', label: 'Attendance count', type: 'number' },
            { key: 'newVisitors', label: 'New visitors', type: 'number' },
            { key: 'highlights', label: 'Highlights', type: 'text' },
            { key: 'prayerNeeds', label: 'Prayer needs', type: 'text' },
          ] as Prisma.InputJsonValue,
        },
        ...ROLLUP_CELL_FORM_DEFINITIONS.map((def) => ({
          churchId,
          kind: def.kind,
          name: def.name,
          description: def.description,
          fields: def.fields as Prisma.InputJsonValue,
        })),
        {
          churchId,
          kind: 'INCIDENT',
          name: 'Incident Report',
          description: 'Report an incident in your cell',
          fields: [
            { key: 'title', label: 'Title', type: 'text', required: true },
            { key: 'description', label: 'Description', type: 'text', required: true },
            { key: 'severity', label: 'Severity', type: 'select', options: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
          ] as Prisma.InputJsonValue,
        },
      ],
    });
    return { seeded: true };
  }

  async listTeaching(user: AuthUser, churchId: string) {
    await this.access.assertCanAccess(user, churchId);
    return this.prisma.cellTeachingResource.findMany({
      where: { churchId, branchId: null },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async upsertTeaching(
    user: AuthUser,
    churchId: string,
    body: {
      id?: string;
      title: string;
      description?: string;
      fileUrl?: string;
      content?: string;
      sortOrder?: number;
    },
  ) {
    await this.access.assertLeadership(user, churchId);
    if (body.id) {
      const existing = await this.prisma.cellTeachingResource.findFirst({
        where: { id: body.id, churchId, branchId: null },
      });
      if (!existing) throw new NotFoundException('Teaching resource not found');
      await this.prisma.cellTeachingResource.updateMany({
        where: { id: existing.id, churchId },
        data: {
          title: body.title.trim(),
          description: body.description?.trim() || null,
          fileUrl: body.fileUrl || null,
          content: body.content || null,
          sortOrder: body.sortOrder,
        },
      });
      return this.prisma.cellTeachingResource.findFirstOrThrow({
        where: { id: existing.id, churchId, branchId: null },
      });
    }
    return this.prisma.cellTeachingResource.create({
      data: {
        churchId,
        title: body.title.trim(),
        description: body.description?.trim() || null,
        fileUrl: body.fileUrl || null,
        content: body.content || null,
        sortOrder: body.sortOrder ?? 0,
      },
    });
  }

  async deleteTeaching(user: AuthUser, churchId: string, id: string) {
    await this.access.assertLeadership(user, churchId);
    const existing = await this.prisma.cellTeachingResource.findFirst({
      where: { id, churchId, branchId: null },
    });
    if (!existing) throw new NotFoundException('Teaching resource not found');
    await this.prisma.cellTeachingResource.deleteMany({
      where: { id: existing.id, churchId },
    });
    return { ok: true };
  }

  async submitReport(
    user: AuthUser,
    churchId: string,
    branchId: string,
    body: { formId: string; payload: Record<string, unknown> },
  ) {
    await this.access.assertBranchAccess(user, churchId, branchId);
    const form = await this.prisma.cellFormDefinition.findFirst({
      where: { id: body.formId, churchId, isActive: true },
    });
    if (!form) throw new NotFoundException('Form not found');
    const report = await this.prisma.cellReport.create({
      data: {
        churchId,
        branchId,
        formId: body.formId,
        submittedByUserId: user.userId,
        payload: body.payload as Prisma.InputJsonValue,
      },
    });
    if (form.kind === 'INCIDENT') {
      const title = String(body.payload.title ?? 'Incident report');
      const description = String(body.payload.description ?? '');
      const kind =
        body.payload.kind === 'WELFARE'
          ? ('WELFARE' as const)
          : ('EVENT' as const);
      const severity =
        kind === 'WELFARE'
          ? ((body.payload.severity as CellIncidentSeverity) ?? 'MEDIUM')
          : 'MEDIUM';
      await this.prisma.cellIncident.create({
        data: {
          churchId,
          branchId,
          kind,
          title,
          description: description || title,
          severity,
          reportedByUserId: user.userId,
        },
      });
    }
    return report;
  }

  async listReports(user: AuthUser, churchId: string, branchId: string) {
    await this.access.assertBranchAccess(user, churchId, branchId);
    return this.prisma.cellReport.findMany({
      where: { churchId, branchId },
      include: {
        form: { select: { id: true, name: true, kind: true } },
        submittedBy: { select: { firstName: true, lastName: true } },
      },
      orderBy: { submittedAt: 'desc' },
      take: 50,
    });
  }

  private nonNegInt(value: unknown, field: string): number {
    if (value === null || value === undefined || value === '') return 0;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!/^\d+$/.test(trimmed)) {
        throw new BadRequestException(`${field} must be a whole number`);
      }
      return Number(trimmed);
    }
    if (typeof value === 'number') {
      if (!Number.isInteger(value) || value < 0) {
        throw new BadRequestException(`${field} must be a non-negative whole number`);
      }
      return value;
    }
    throw new BadRequestException(`${field} must be a whole number`);
  }

  private startOfWeek(date: Date): Date {
    const d = new Date(date);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  private formatWeekLabel(date: Date): string {
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  private attendanceMeetingDateKey(meetingDate: Date | null, weekStart: Date): string {
    return normalizeCellMeetingDateUtc(meetingDate ?? weekStart).toISOString().slice(0, 10);
  }

  private async assertAttendanceMeetingDateAvailable(
    churchId: string,
    branchId: string,
    meetingDateUtc: Date,
    excludeAttendanceId?: string,
  ) {
    const key = meetingDateUtc.toISOString().slice(0, 10);
    const rows = await this.prisma.cellAttendance.findMany({
      where: {
        churchId,
        branchId,
        ...(excludeAttendanceId ? { id: { not: excludeAttendanceId } } : {}),
      },
      select: { id: true, meetingDate: true, weekStart: true },
    });
    const clash = rows.find(
      (row) => this.attendanceMeetingDateKey(row.meetingDate, row.weekStart) === key,
    );
    if (clash) {
      throw new ConflictException(
        'Attendance for this meeting date is already recorded. Edit the existing entry instead.',
      );
    }
  }

  async recordAttendance(
    user: AuthUser,
    churchId: string,
    branchId: string,
    body: {
      weekStart?: string;
      meetingDate?: string;
      presentCount?: number;
      absentCount?: number;
      maleCount?: number;
      femaleCount?: number;
      boysCount?: number;
      girlsCount?: number;
      testifiersCount?: number;
      firstTimersCount?: number;
      notes?: string;
      meetingId?: string;
    },
  ) {
    const ctx = await this.access.assertBranchAccess(user, churchId, branchId);
    if (body.notes?.trim()) {
      await this.access.assertCanWriteAttendanceNotes(user, churchId, branchId);
    }

    const maleCount = this.nonNegInt(body.maleCount, 'maleCount');
    const femaleCount = this.nonNegInt(body.femaleCount, 'femaleCount');
    const boysCount = this.nonNegInt(body.boysCount, 'boysCount');
    const girlsCount = this.nonNegInt(body.girlsCount, 'girlsCount');
    const testifiersCount = this.nonNegInt(body.testifiersCount, 'testifiersCount');
    const firstTimersCount = this.nonNegInt(body.firstTimersCount, 'firstTimersCount');

    const demographicTotal = maleCount + femaleCount + boysCount + girlsCount;
    const presentCount =
      body.presentCount != null && Number.isFinite(Number(body.presentCount))
        ? this.nonNegInt(body.presentCount, 'presentCount')
        : demographicTotal;
    const totalPresent = demographicTotal > 0 ? demographicTotal : presentCount;
    if (testifiersCount > totalPresent) {
      throw new BadRequestException('Testifiers cannot exceed total present.');
    }

    const meetingDateRaw = body.meetingDate ?? body.weekStart;
    if (!meetingDateRaw) {
      throw new BadRequestException('Meeting date is required (Saturday only)');
    }
    const meetingDate = normalizeCellMeetingDateUtc(assertCellMeetingSaturday(meetingDateRaw));
    const weekStart = body.weekStart ? new Date(body.weekStart) : this.startOfWeek(meetingDate);
    if (Number.isNaN(weekStart.getTime())) {
      throw new BadRequestException('Invalid week start');
    }

    await this.assertAttendanceMeetingDateAvailable(churchId, branchId, meetingDate);

    let meetingId: string | null = null;
    if (body.meetingId?.trim()) {
      const meeting = await this.prisma.cellMeeting.findFirst({
        where: { id: body.meetingId.trim(), churchId, branchId },
        select: { id: true },
      });
      if (!meeting) {
        throw new BadRequestException('Meeting does not belong to this branch');
      }
      meetingId = meeting.id;
    }

    return this.prisma.cellAttendance.create({
      data: {
        churchId,
        branchId,
        meetingId,
        weekStart,
        meetingDate,
        presentCount,
        absentCount:
          body.absentCount != null ? this.nonNegInt(body.absentCount, 'absentCount') : null,
        maleCount,
        femaleCount,
        boysCount,
        girlsCount,
        testifiersCount,
        firstTimersCount,
        notes: body.notes?.trim() || null,
        recordedByUserId: user.userId,
      },
    }).then(async (row) => {
      await this.notifyLeadershipOfAttendance(churchId, branchId, row, 'created');
      await this.notifyWsfAdminOfAttendanceComment(churchId, branchId, row, 'created', '');
      return this.redactAttendanceNotesForViewer(ctx, branchId, row);
    });
  }

  async updateAttendance(
    user: AuthUser,
    churchId: string,
    branchId: string,
    attendanceId: string,
    body: {
      weekStart?: string;
      meetingDate?: string;
      presentCount?: number;
      absentCount?: number;
      maleCount?: number;
      femaleCount?: number;
      boysCount?: number;
      girlsCount?: number;
      testifiersCount?: number;
      firstTimersCount?: number;
      notes?: string;
    },
  ) {
    const ctx = await this.access.assertBranchAccess(user, churchId, branchId);
    const existing = await this.prisma.cellAttendance.findFirst({
      where: { id: attendanceId, churchId, branchId },
    });
    if (!existing) throw new NotFoundException('Attendance record not found');

    const priorNotes = (existing.notes ?? '').trim();
    const notesChanging =
      body.notes !== undefined && (body.notes?.trim() || '') !== priorNotes;
    if (notesChanging) {
      await this.access.assertCanWriteAttendanceNotes(user, churchId, branchId);
    }

    const maleCount =
      body.maleCount != null ? this.nonNegInt(body.maleCount, 'maleCount') : existing.maleCount;
    const femaleCount =
      body.femaleCount != null
        ? this.nonNegInt(body.femaleCount, 'femaleCount')
        : existing.femaleCount;
    const boysCount =
      body.boysCount != null ? this.nonNegInt(body.boysCount, 'boysCount') : existing.boysCount;
    const girlsCount =
      body.girlsCount != null ? this.nonNegInt(body.girlsCount, 'girlsCount') : existing.girlsCount;
    const testifiersCount =
      body.testifiersCount != null
        ? this.nonNegInt(body.testifiersCount, 'testifiersCount')
        : existing.testifiersCount;
    const firstTimersCount =
      body.firstTimersCount != null
        ? this.nonNegInt(body.firstTimersCount, 'firstTimersCount')
        : existing.firstTimersCount;

    const demographicTotal = maleCount + femaleCount + boysCount + girlsCount;
    const presentCount =
      body.presentCount != null
        ? this.nonNegInt(body.presentCount, 'presentCount')
        : demographicTotal > 0
          ? demographicTotal
          : existing.presentCount;
    const totalPresent = demographicTotal > 0 ? demographicTotal : presentCount;
    if (testifiersCount > totalPresent) {
      throw new BadRequestException('Testifiers cannot exceed total present.');
    }

    const meetingDateRaw = body.meetingDate
      ? body.meetingDate
      : (existing.meetingDate ?? existing.weekStart).toISOString().slice(0, 10);
    const meetingDate = normalizeCellMeetingDateUtc(assertCellMeetingSaturday(meetingDateRaw));
    const weekStart = body.weekStart
      ? new Date(body.weekStart)
      : this.startOfWeek(meetingDate);

    await this.assertAttendanceMeetingDateAvailable(
      churchId,
      branchId,
      meetingDate,
      attendanceId,
    );

    const updatedCount = await this.prisma.cellAttendance.updateMany({
      where: { id: attendanceId, churchId, branchId },
      data: {
        weekStart,
        meetingDate,
        presentCount,
        absentCount:
          body.absentCount != null && Number.isFinite(body.absentCount)
            ? Math.floor(body.absentCount)
            : existing.absentCount,
        maleCount,
        femaleCount,
        boysCount,
        girlsCount,
        testifiersCount,
        firstTimersCount,
        notes: body.notes !== undefined ? body.notes?.trim() || null : existing.notes,
      },
    });
    if (updatedCount.count !== 1) throw new NotFoundException('Attendance record not found');
    const row = await this.prisma.cellAttendance.findFirstOrThrow({
      where: { id: attendanceId, churchId, branchId },
    });

    await this.notifyLeadershipOfAttendance(churchId, branchId, row, 'updated');
    await this.notifyWsfAdminOfAttendanceComment(
      churchId,
      branchId,
      row,
      'updated',
      priorNotes,
    );
    return this.redactAttendanceNotesForViewer(ctx, branchId, row);
  }

  async listRollCallSessions(
    user: AuthUser,
    churchId: string,
    branchId: string,
    from?: string,
    to?: string,
  ) {
    await this.access.assertBranchMinisterWrite(user, churchId, branchId);
    const where: Prisma.CellRollCallSessionWhereInput = { churchId, branchId };
    if (from || to) {
      where.meetingDate = {};
      if (from) where.meetingDate.gte = normalizeCellMeetingDateUtc(from);
      if (to) where.meetingDate.lte = normalizeCellMeetingDateUtc(to);
    }
    const sessions = await this.prisma.cellRollCallSession.findMany({
      where,
      orderBy: { meetingDate: 'desc' },
      take: 52,
      include: {
        _count: { select: { entries: true } },
        entries: { where: { status: 'PRESENT' }, select: { id: true } },
      },
    });
    return sessions.map((s) => ({
      id: s.id,
      meetingDate: s.meetingDate.toISOString(),
      presentCount: s.entries.length,
      entryCount: s._count.entries,
      recordedAt: s.updatedAt.toISOString(),
    }));
  }

  async getRollCallSession(
    user: AuthUser,
    churchId: string,
    branchId: string,
    sessionId: string,
  ) {
    await this.access.assertBranchMinisterWrite(user, churchId, branchId);
    const session = await this.prisma.cellRollCallSession.findFirst({
      where: { id: sessionId, churchId, branchId },
      include: {
        entries: {
          include: {
            member: {
              select: { id: true, firstName: true, lastName: true },
            },
          },
        },
      },
    });
    if (!session) throw new NotFoundException('Roll call session not found');
    const branchMemberIds = new Set(
      (
        await this.prisma.cellBranchMember.findMany({
          where: { churchId, branchId },
          select: { memberId: true },
        })
      ).map((row) => row.memberId),
    );
    const entries = session.entries.filter((e) => branchMemberIds.has(e.memberId));
    return {
      id: session.id,
      meetingDate: session.meetingDate.toISOString(),
      entries: entries.map((e) => ({
        memberId: e.memberId,
        status: e.status,
        name: `${e.member.firstName} ${e.member.lastName}`.trim(),
      })),
    };
  }

  async upsertRollCallSession(
    user: AuthUser,
    churchId: string,
    branchId: string,
    body: UpsertCellRollCallInput,
  ) {
    await this.access.assertBranchMinisterWrite(user, churchId, branchId);
    const meetingDate = assertRollCallMeetingDateWindow(body.meetingDate);
    const memberIds = [...new Set(body.entries.map((e) => e.memberId))];
    const roster = await this.prisma.cellBranchMember.findMany({
      where: { churchId, branchId, memberId: { in: memberIds } },
      select: { memberId: true },
    });
    if (roster.length !== memberIds.length) {
      throw new BadRequestException('Every roll-call entry must be a member of this cell');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const session = await tx.cellRollCallSession.upsert({
        where: {
          churchId_branchId_meetingDate: { churchId, branchId, meetingDate },
        },
        create: {
          churchId,
          branchId,
          meetingDate,
          recordedByUserId: user.userId,
        },
        update: { recordedByUserId: user.userId },
      });
      await tx.cellRollCallEntry.deleteMany({ where: { sessionId: session.id } });
      await tx.cellRollCallEntry.createMany({
        data: body.entries.map((e) => ({
          churchId,
          sessionId: session.id,
          memberId: e.memberId,
          status: e.status,
        })),
      });
      return session.id;
    });
    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_ROLL_CALL_RECORDED',
      targetType: 'CellBranch',
      targetId: branchId,
      metadata: { meetingDate: meetingDate.toISOString(), sessionId: result },
    });
    await this.evaluateRollCallAbsenceAlerts(user, churchId, branchId);
    return this.getRollCallSession(user, churchId, branchId, result);
  }

  async listBranchReminders(user: AuthUser, churchId: string, branchId: string) {
    await this.access.assertBranchAccess(user, churchId, branchId);
    return this.buildBranchReminderRows(churchId, branchId);
  }

  async pokeCellMember(
    user: AuthUser,
    churchId: string,
    branchId: string,
    body: PokeCellMemberInput,
  ) {
    await this.access.assertBranchMinisterWrite(user, churchId, branchId);
    const link = await this.prisma.cellBranchMember.findFirst({
      where: { churchId, branchId, memberId: body.memberId },
      include: {
        member: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            userId: true,
          },
        },
      },
    });
    if (!link?.member) throw new NotFoundException('Member not in this cell');
    const member = link.member;
    const name = `${member.firstName} ${member.lastName}`.trim();
    const channels = {
      email: body.channels?.email !== false,
      whatsapp: body.channels?.whatsapp !== false,
      inApp: body.channels?.inApp !== false,
    };
    const subject = 'We Miss You';
    const text = `Hello ${member.firstName},\n\nYour cell family misses you! We would love to see you at the next Saturday meeting.\n`;
    if (channels.email && member.email) {
      await this.email.send({
        to: member.email,
        subject,
        body: text,
        html: `<p>${escapeHtml(text).replace(/\n/g, '<br/>')}</p>`,
        churchId,
        purpose: 'connect',
      });
    }
    if (channels.whatsapp && member.phone) {
      await trySendWhatsApp(this.sms, this.logger, {
        to: member.phone,
        body: `${subject}\n\n${text}`,
        churchId,
        label: 'Cell poke',
      });
    }
    if (channels.inApp && member.userId) {
      await this.prisma.notification.create({
        data: {
          churchId,
          userId: member.userId,
          title: subject,
          body: text.slice(0, 2000),
          type: 'GENERAL',
          data: { kind: 'CELL_WE_MISS_YOU', branchId },
        },
      });
    }
    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_MEMBER_POKE',
      targetType: 'Member',
      targetId: member.id,
      metadata: { branchId },
    });
    return { ok: true };
  }

  private async buildBranchReminderRows(churchId: string, branchId: string) {
    const sessions = await this.prisma.cellRollCallSession.findMany({
      where: { churchId, branchId },
      orderBy: { meetingDate: 'desc' },
      take: 8,
      select: {
        id: true,
        meetingDate: true,
        entries: { select: { memberId: true, status: true } },
      },
    });
    const roster = await this.prisma.cellBranchMember.findMany({
      where: { churchId, branchId },
      include: {
        member: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    const sorted = [...sessions].sort(
      (a, b) => b.meetingDate.getTime() - a.meetingDate.getTime(),
    );
    return roster.map((link) => {
      const memberId = link.memberId;
      let consecutiveAbsent = 0;
      for (const s of sorted) {
        const entry = s.entries.find((e) => e.memberId === memberId);
        if (entry?.status === 'PRESENT') break;
        if (entry?.status === 'EXCUSED') break;
        consecutiveAbsent += 1;
      }
      const redFlag = consecutiveAbsent >= 2;
      const critical = consecutiveAbsent >= 4;
      return {
        memberId,
        name: `${link.member.firstName} ${link.member.lastName}`.trim(),
        consecutiveSaturdayAbsences: consecutiveAbsent,
        redFlag,
        critical,
      };
    });
  }

  private async evaluateRollCallAbsenceAlerts(
    user: AuthUser,
    churchId: string,
    branchId: string,
  ) {
    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      select: { name: true, leaderUserId: true },
    });
    if (!branch?.leaderUserId) return;
    const rows = await this.buildBranchReminderRows(churchId, branchId);
    const minister = await this.prisma.user.findFirst({
      where: { id: branch.leaderUserId, churchId },
      select: { id: true, email: true, firstName: true },
    });
    if (!minister) return;

    for (const row of rows) {
      if (row.redFlag) {
        const dedupeKey = `CELL_ABSENCE_FLAG:${branchId}:${row.memberId}:${row.consecutiveSaturdayAbsences}`;
        const existing = await this.prisma.notification.findFirst({
          where: {
            churchId,
            userId: minister.id,
            title: { contains: row.name },
            body: { contains: 'consecutive Saturday' },
            sentAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
          },
        });
        if (!existing && row.consecutiveSaturdayAbsences === 2) {
          await this.prisma.notification.create({
            data: {
              churchId,
              userId: minister.id,
              title: `Attendance flag: ${row.name}`,
              body: `${row.name} has missed 2 consecutive Saturday roll calls. Consider reaching out.`,
              type: 'GENERAL',
              data: { kind: 'CELL_ABSENCE_FLAG', branchId, memberId: row.memberId, dedupeKey },
            },
          });
        }
      }
      if (row.critical) {
        const subject = `Check Up On Your Member "${row.name}" Now`;
        const already = await this.prisma.notification.findFirst({
          where: {
            churchId,
            userId: minister.id,
            data: {
              path: ['kind'],
              equals: 'CELL_ABSENCE_4WEEK',
            },
          },
        });
        void already;
        const recent = await this.prisma.notification.findFirst({
          where: {
            churchId,
            userId: minister.id,
            sentAt: { gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000) },
            body: { contains: row.name },
            title: subject,
          },
        });
        if (!recent) {
          const body = `${row.name} has missed 4 consecutive Saturday roll calls. Please check up on them now.`;
          await this.prisma.notification.create({
            data: {
              churchId,
              userId: minister.id,
              title: subject,
              body,
              type: 'GENERAL',
              data: { kind: 'CELL_ABSENCE_4WEEK', branchId, memberId: row.memberId },
            },
          });
          if (minister.email) {
            await this.email.send({
              to: minister.email,
              subject,
              body,
              html: `<p>${escapeHtml(body)}</p>`,
              churchId,
              purpose: 'connect',
            });
          }
        }
      }
    }
    void user;
  }

  async rollCallMemberStats(
    user: AuthUser,
    churchId: string,
    branchId: string,
    sessionsLimit = 12,
  ) {
    await this.access.assertBranchMinisterWrite(user, churchId, branchId);
    const sessions = await this.prisma.cellRollCallSession.findMany({
      where: { churchId, branchId },
      orderBy: { meetingDate: 'desc' },
      take: Math.min(Math.max(sessionsLimit, 1), 52),
      select: {
        id: true,
        meetingDate: true,
        entries: { select: { memberId: true, status: true } },
      },
    });
    const roster = await this.prisma.cellBranchMember.findMany({
      where: { churchId, branchId },
      include: {
        member: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    const sessionCount = sessions.length;
    const entryBySessionMember = new Map<string, string>();
    for (const s of sessions) {
      for (const e of s.entries) {
        entryBySessionMember.set(`${s.id}:${e.memberId}`, e.status);
      }
    }

    return roster.map((link) => {
      let present = 0;
      for (const s of sessions) {
        const status = entryBySessionMember.get(`${s.id}:${link.memberId}`) ?? 'ABSENT';
        if (status === 'PRESENT') present += 1;
      }
      const rate = sessionCount > 0 ? Math.round((present / sessionCount) * 100) : null;
      return {
        memberId: link.memberId,
        name: `${link.member.firstName} ${link.member.lastName}`.trim(),
        presentCount: present,
        sessionsInWindow: sessionCount,
        attendanceRatePercent: rate,
      };
    });
  }

  /** Attendance comment on a report — WSF Secretary recipients only. */
  private async notifyWsfAdminOfAttendanceComment(
    churchId: string,
    branchId: string,
    row: {
      id: string;
      weekStart: Date;
      meetingDate: Date | null;
      presentCount: number;
      notes: string | null;
    },
    action: 'created' | 'updated',
    previousNotesTrim = '',
  ) {
    const comment = row.notes?.trim();
    if (!comment) return;
    if (action === 'updated' && comment === previousNotesTrim) return;
    const commentForNotify = comment.length > 500 ? `${comment.slice(0, 497)}…` : comment;

    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      select: { name: true },
    });
    const branchName = branch?.name ?? 'Branch/Cell';
    const meetingDate = row.meetingDate ?? row.weekStart;
    const dateLabel = meetingDate.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    const title = `[Cell comment] ${branchName} — ${dateLabel}`;
    const body = [
      `Branch/Cell: ${branchName}`,
      `Date: ${dateLabel}`,
      `Present: ${row.presentCount}`,
      ``,
      `Comment:`,
      commentForNotify,
    ].join('\n');

    const wsfAdmins = await this.prisma.user.findMany({
      where: {
        churchId,
        isActive: true,
        roles: { some: { role: { name: 'WSF_ADMIN' } } },
      },
      select: { id: true },
    });
    for (const target of wsfAdmins) {
      await this.commQueue.enqueue(churchId, {
        kind: 'DEPARTMENT_WEEKLY_REPORT',
        title,
        body,
        channels: ['IN_APP'],
        targetUserId: target.id,
        metadata: {
          tags: ['Attendance Report', 'Comment', 'WSF'],
          branchId,
          branchName,
          attendanceId: row.id,
          action,
          reportType: 'Attendance comment',
        },
      });
    }
  }

  private async notifyLeadershipOfAttendance(
    churchId: string,
    branchId: string,
    row: {
      id: string;
      weekStart: Date;
      meetingDate: Date | null;
      presentCount: number;
      maleCount: number;
      femaleCount: number;
      boysCount: number;
      girlsCount: number;
      testifiersCount: number;
      firstTimersCount: number;
      createdAt: Date;
    },
    action: 'created' | 'updated',
  ) {
    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      select: { name: true },
    });
    const branchName = branch?.name ?? 'Branch/Cell';
    const meetingDate = row.meetingDate ?? row.weekStart;
    const dateLabel = meetingDate.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    const timestamp = new Date().toISOString();
    const title = `[Attendance Report] ${branchName} — ${dateLabel}`;
    const body = [
      `Tags: Branch/Cell Name · Date · Attendance Report · Timestamp`,
      ``,
      `Branch/Cell Name: ${branchName}`,
      `Date: ${dateLabel}`,
      `Attendance Report: ${action === 'created' ? 'New' : 'Updated'} weekly attendance`,
      `Timestamp: ${timestamp}`,
      ``,
      `Male: ${row.maleCount}`,
      `Female: ${row.femaleCount}`,
      `Boys: ${row.boysCount}`,
      `Girls: ${row.girlsCount}`,
      `Testifiers: ${row.testifiersCount}`,
      `First Timers: ${row.firstTimersCount}`,
      `Total present: ${row.presentCount}`,
    ].join('\n');

    const staffUsers = await this.prisma.user.findMany({
      where: {
        churchId,
        isActive: true,
        roles: { some: { role: { name: { in: ['ADMIN', 'PASTOR'] } } } },
      },
      select: { id: true },
    });

    const recipientIds = new Set(staffUsers.map((u) => u.id));
    const branchMeta = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      select: {
        provinceId: true,
        province: { select: { leaderUserId: true, leader: { select: { id: true, isActive: true } } } },
      },
    });
    const pl = branchMeta?.province?.leader;
    if (pl?.isActive) {
      recipientIds.add(pl.id);
    }

    for (const targetUserId of recipientIds) {
      await this.commQueue.enqueue(churchId, {
        kind: 'DEPARTMENT_WEEKLY_REPORT',
        title,
        body,
        channels: ['IN_APP'],
        targetUserId,
        metadata: {
          tags: ['Branch/Cell Name', 'Date', 'Attendance Report', 'Timestamp'],
          branchId,
          branchName,
          date: dateLabel,
          reportType: 'Attendance Report',
          timestamp,
          attendanceId: row.id,
          action,
          presentCount: row.presentCount,
          maleCount: row.maleCount,
          femaleCount: row.femaleCount,
          boysCount: row.boysCount,
          girlsCount: row.girlsCount,
          firstTimersCount: row.firstTimersCount,
          testifiersCount: row.testifiersCount,
        },
      });
    }
  }

  /**
   * Full cell/ministry digest: one row per province → one Admin + one Pastor.
   * Sent via REPORTS SMTP. Window defaults to the Mon–Sun week containing `asOf`.
   */
  async sendFullCellDigest(churchId: string, asOfInput?: string) {
    await this.access.assertModuleEnabled(churchId);
    const asOf = asOfInput ? new Date(asOfInput) : new Date();
    if (Number.isNaN(asOf.getTime())) {
      throw new BadRequestException('Invalid date');
    }
    const weekStart = this.startOfWeek(asOf);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 7);
    const weekLabel = `${weekStart.toISOString().slice(0, 10)} → ${new Date(weekEnd.getTime() - 86400000).toISOString().slice(0, 10)}`;

    const provinces = await this.prisma.cellProvince.findMany({
      where: { churchId },
      select: {
        id: true,
        name: true,
        branches: { select: { id: true } },
      },
      orderBy: { name: 'asc' },
    });

    const allBranchIds = provinces.flatMap((p) => p.branches.map((b) => b.id));
    const attendance = allBranchIds.length
      ? await this.prisma.cellAttendance.findMany({
          where: {
            churchId,
            branchId: { in: allBranchIds },
            weekStart: { gte: weekStart, lt: weekEnd },
          },
          select: {
            branchId: true,
            presentCount: true,
            maleCount: true,
            femaleCount: true,
            boysCount: true,
            girlsCount: true,
            testifiersCount: true,
            firstTimersCount: true,
          },
        })
      : [];

    type Acc = {
      present: number;
      male: number;
      female: number;
      boys: number;
      girls: number;
      testifiers: number;
      firstTimers: number;
      records: number;
    };
    const empty = (): Acc => ({
      present: 0,
      male: 0,
      female: 0,
      boys: 0,
      girls: 0,
      testifiers: 0,
      firstTimers: 0,
      records: 0,
    });

    const rows = provinces.map((province) => {
      const branchIds = new Set(province.branches.map((b) => b.id));
      const totals = attendance
        .filter((a) => branchIds.has(a.branchId))
        .reduce((acc, r) => {
          acc.present += r.presentCount;
          acc.male += r.maleCount;
          acc.female += r.femaleCount;
          acc.boys += r.boysCount;
          acc.girls += r.girlsCount;
          acc.testifiers += r.testifiersCount;
          acc.firstTimers += r.firstTimersCount;
          acc.records += 1;
          return acc;
        }, empty());
      return {
        name: province.name,
        branchCount: province.branches.length,
        ...totals,
      };
    });

    const church = await this.prisma.church.findFirst({
      where: { id: churchId },
      select: { name: true },
    });
    const churchName = church?.name ?? 'Church';
    const subject = `${churchName} — Cell/Ministry weekly digest (${weekLabel})`;

    const tableRows = rows
      .map(
        (r) =>
          `<tr>
            <td style="padding:8px;border:1px solid #ddd">${escapeHtml(r.name)}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:right">${r.branchCount}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:right">${r.records}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:right">${r.present}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:right">${r.male}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:right">${r.female}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:right">${r.boys}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:right">${r.girls}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:right">${r.testifiers}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:right">${r.firstTimers}</td>
          </tr>`,
      )
      .join('');

    const html = `
      <p>Cell/Ministry province summary for <strong>${escapeHtml(churchName)}</strong> (${escapeHtml(weekLabel)}).</p>
      <table style="border-collapse:collapse;width:100%;font-family:sans-serif;font-size:14px">
        <thead>
          <tr style="background:#f5f5f5">
            <th style="padding:8px;border:1px solid #ddd;text-align:left">Province</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Cells</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Reports</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Present</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Male</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Female</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Boys</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Girls</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Testifiers</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">First timers</th>
          </tr>
        </thead>
        <tbody>
          ${tableRows || `<tr><td colspan="10" style="padding:8px;border:1px solid #ddd">No provinces configured</td></tr>`}
        </tbody>
      </table>
      <p style="color:#666;font-size:12px;margin-top:16px">Sent automatically Saturdays at 21:00 Europe/London, or on demand from Church Hub.</p>
    `;

    const text = [
      `Cell/Ministry province summary for ${churchName} (${weekLabel})`,
      '',
      'Province | Cells | Reports | Present | Male | Female | Boys | Girls | Testifiers | First timers',
      ...rows.map(
        (r) =>
          `${r.name} | ${r.branchCount} | ${r.records} | ${r.present} | ${r.male} | ${r.female} | ${r.boys} | ${r.girls} | ${r.testifiers} | ${r.firstTimers}`,
      ),
    ].join('\n');

    const recipients = await findOneAdminAndOnePastor(this.prisma, churchId);
    let emailed = 0;
    for (const recipient of recipients) {
      await this.email.send({
        to: recipient.email,
        subject,
        body: text,
        html,
        churchId,
        purpose: 'reports',
      });
      await trySendWhatsApp(this.sms, this.logger, {
        to: recipient.phone,
        body: `${subject}\n\n${text}`,
        churchId,
        label: 'Cell weekly digest',
      });
      await this.prisma.notification.create({
        data: {
          churchId,
          userId: recipient.id,
          title: subject,
          body: text.slice(0, 2000),
          type: 'DEPARTMENT_WEEKLY_REPORT',
          data: {
            digest: true,
            cellDigest: true,
            weekStart: weekStart.toISOString(),
            role: recipient.role,
          } as Prisma.InputJsonValue,
        },
      });
      emailed++;
    }

    return {
      weekLabel,
      provinces: rows.length,
      recipients: recipients.map((r) => ({ role: r.role, email: r.email })),
      emailed,
    };
  }

  async runCellDigestsForAllChurches() {
    const churches = await this.prisma.church.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    let digests = 0;
    for (const church of churches) {
      try {
        await this.sendFullCellDigest(church.id);
        digests++;
      } catch (err) {
        // Module may be disabled for some churches
        if (err instanceof ForbiddenException || err instanceof NotFoundException) {
          continue;
        }
        throw err;
      }
    }
    return { churches: churches.length, digests };
  }

  /** Saturday 21:00 Europe/London unless a platform owner set another window. */
  async runDueCellDigests(now = new Date()) {
    const churches = await this.prisma.church.findMany({
      where: { isActive: true },
      select: { id: true, timezone: true, settings: true },
    });
    let digests = 0;
    for (const church of churches) {
      const schedule = readOperationalEmailSchedules(church.settings, church.timezone).cellDigest;
      const slot = isExactHourDue(now, schedule);
      const key = `${church.id}:${slot.dateKey}`;
      if (!slot.due || this.cellDigestSent.has(key)) continue;
      this.cellDigestSent.add(key);
      try {
        await this.sendFullCellDigest(church.id);
        digests++;
      } catch (err) {
        this.cellDigestSent.delete(key);
        if (err instanceof ForbiddenException || err instanceof NotFoundException) continue;
        throw err;
      }
    }
    return { churches: churches.length, digests };
  }

  async listAttendance(user: AuthUser, churchId: string, branchId: string) {
    const ctx = await this.access.assertBranchAccess(user, churchId, branchId);
    const rows = await this.prisma.cellAttendance.findMany({
      where: { churchId, branchId },
      orderBy: { weekStart: 'desc' },
      take: 26,
    });
    return rows.map((row) => this.redactAttendanceNotesForViewer(ctx, branchId, row));
  }

  private redactAttendanceNotesForViewer<T extends { notes: string | null }>(
    ctx: import('./ministry-cells-access.service').MinistryCellsResolved,
    branchId: string,
    row: T,
  ): T {
    if (this.access.canViewAttendanceNotes(ctx, branchId)) return row;
    return { ...row, notes: null };
  }

  /** Last 4 weeks of demographic totals + growth for a single branch. */
  async getBranchAnalytics(user: AuthUser, churchId: string, branchId: string) {
    await this.access.assertBranchAccess(user, churchId, branchId);
    await this.getBranchOrThrow(churchId, branchId);

    const now = new Date();
    const windowStart = this.startOfWeek(new Date(now));
    windowStart.setDate(windowStart.getDate() - 21);

    const rows = await this.prisma.cellAttendance.findMany({
      where: {
        churchId,
        branchId,
        weekStart: { gte: windowStart },
      },
      orderBy: { weekStart: 'asc' },
      select: {
        weekStart: true,
        meetingDate: true,
        presentCount: true,
        maleCount: true,
        femaleCount: true,
        boysCount: true,
        girlsCount: true,
        testifiersCount: true,
        firstTimersCount: true,
      },
    });

    type Bucket = {
      weekStart: string;
      label: string;
      male: number;
      female: number;
      boys: number;
      girls: number;
      testifiers: number;
      firstTimers: number;
      total: number;
    };

    const byWeek = new Map<string, Bucket>();
    for (const row of rows) {
      const key = this.startOfWeek(row.weekStart).toISOString().slice(0, 10);
      const existing = byWeek.get(key) ?? {
        weekStart: key,
        label: this.formatWeekLabel(this.startOfWeek(row.weekStart)),
        male: 0,
        female: 0,
        boys: 0,
        girls: 0,
        testifiers: 0,
        firstTimers: 0,
        total: 0,
      };
      existing.male += row.maleCount;
      existing.female += row.femaleCount;
      existing.boys += row.boysCount;
      existing.girls += row.girlsCount;
      existing.testifiers += row.testifiersCount;
      existing.firstTimers += row.firstTimersCount;
      const demoSum = row.maleCount + row.femaleCount + row.boysCount + row.girlsCount;
      existing.total += demoSum > 0 ? demoSum : row.presentCount;
      byWeek.set(key, existing);
    }

    const weeks: Bucket[] = [];
    for (let i = 3; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i * 7);
      const start = this.startOfWeek(d);
      const key = start.toISOString().slice(0, 10);
      weeks.push(
        byWeek.get(key) ?? {
          weekStart: key,
          label: this.formatWeekLabel(start),
          male: 0,
          female: 0,
          boys: 0,
          girls: 0,
          testifiers: 0,
          firstTimers: 0,
          total: 0,
        },
      );
    }

    const totals = weeks.reduce(
      (acc, w) => ({
        male: acc.male + w.male,
        female: acc.female + w.female,
        boys: acc.boys + w.boys,
        girls: acc.girls + w.girls,
        testifiers: acc.testifiers + w.testifiers,
        firstTimers: acc.firstTimers + w.firstTimers,
        total: acc.total + w.total,
      }),
      { male: 0, female: 0, boys: 0, girls: 0, testifiers: 0, firstTimers: 0, total: 0 },
    );

    const firstHalf = weeks.slice(0, 2).reduce((s, w) => s + w.total, 0);
    const secondHalf = weeks.slice(2, 4).reduce((s, w) => s + w.total, 0);
    const growthPercent =
      firstHalf === 0
        ? secondHalf > 0
          ? 100
          : 0
        : Math.round(((secondHalf - firstHalf) / firstHalf) * 1000) / 10;

    const demographicPie = [
      { name: 'Male', value: totals.male },
      { name: 'Female', value: totals.female },
      { name: 'Boys', value: totals.boys },
      { name: 'Girls', value: totals.girls },
    ].filter((d) => d.value > 0);

    return {
      periodWeeks: 4,
      windowStart: windowStart.toISOString(),
      weeks,
      totals,
      growthPercent,
      demographicPie,
      firstTimersTotal: totals.firstTimers,
      testifiersTotal: totals.testifiers,
    };
  }

  async listIncidents(user: AuthUser, churchId: string, branchId: string) {
    await this.access.assertBranchAccess(user, churchId, branchId);
    return this.prisma.cellIncident.findMany({
      where: { churchId, branchId },
      include: {
        reportedBy: { select: { firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateIncident(
    user: AuthUser,
    churchId: string,
    incidentId: string,
    body: { status?: CellIncidentStatus; severity?: CellIncidentSeverity },
  ) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    const incident = await this.prisma.cellIncident.findFirst({
      where: { id: incidentId, churchId },
    });
    if (!incident) throw new NotFoundException('Incident not found');
    if (ctx.role === 'cellLeader' && ctx.leaderBranchId !== incident.branchId) {
      throw new ForbiddenException('Cannot update incidents for other branches');
    }
    const ok = await this.prisma.cellIncident.updateMany({
      where: { id: incidentId, churchId },
      data: { status: body.status, severity: body.severity },
    });
    if (ok.count !== 1) throw new NotFoundException('Incident not found');
    return this.prisma.cellIncident.findFirstOrThrow({ where: { id: incidentId, churchId } });
  }

  async listPrayers(user: AuthUser, churchId: string, branchId: string) {
    await this.access.assertBranchAccess(user, churchId, branchId);
    return this.prisma.cellPrayerRequest.findMany({
      where: { churchId, branchId },
      include: {
        member: { select: { firstName: true, lastName: true } },
        createdBy: { select: { firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createPrayer(
    user: AuthUser,
    churchId: string,
    branchId: string,
    body: {
      title: string;
      body?: string;
      memberId?: string;
      isAnonymous?: boolean;
    },
  ) {
    await this.access.assertBranchAccess(user, churchId, branchId);
    if (body.memberId && !body.isAnonymous) {
      const member = await this.prisma.member.findFirst({
        where: { id: body.memberId, churchId, deletedAt: null },
        select: { id: true },
      });
      if (!member) throw new BadRequestException('Member not found');
    }
    return this.prisma.cellPrayerRequest.create({
      data: {
        churchId,
        branchId,
        title: body.title.trim(),
        body: body.body?.trim() || null,
        memberId: body.isAnonymous ? null : body.memberId || null,
        isAnonymous: body.isAnonymous ?? false,
        createdByUserId: user.userId,
      },
    });
  }

  async updatePrayer(
    user: AuthUser,
    churchId: string,
    prayerId: string,
    body: { status?: CellPrayerStatus },
  ) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    const prayer = await this.prisma.cellPrayerRequest.findFirst({
      where: { id: prayerId, churchId },
    });
    if (!prayer) throw new NotFoundException('Prayer request not found');
    if (ctx.role === 'cellLeader' && ctx.leaderBranchId !== prayer.branchId) {
      throw new ForbiddenException('Cannot update prayers for other branches');
    }
    const ok = await this.prisma.cellPrayerRequest.updateMany({
      where: { id: prayerId, churchId },
      data: { status: body.status },
    });
    if (ok.count !== 1) throw new NotFoundException('Prayer request not found');
    return this.prisma.cellPrayerRequest.findFirstOrThrow({ where: { id: prayerId, churchId } });
  }

  async listMessages(user: AuthUser, churchId: string, branchId: string) {
    await this.access.assertBranchAccess(user, churchId, branchId);
    return this.prisma.cellMessage.findMany({
      where: {
        churchId,
        branchId,
        OR: [{ fromUserId: user.userId }, { toUserId: user.userId }],
      },
      include: {
        fromUser: { select: { id: true, firstName: true, lastName: true } },
        toUser: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
  }

  async sendMessage(
    user: AuthUser,
    churchId: string,
    branchId: string,
    body: { toUserId: string; body: string },
  ) {
    const ctx = await this.access.assertBranchAccess(user, churchId, branchId);
    const branch = await this.getBranchOrThrow(churchId, branchId);
    const toUser = await this.prisma.user.findFirst({
      where: { id: body.toUserId, churchId },
      include: { roles: { include: { role: true } } },
    });
    if (!toUser) throw new NotFoundException('Recipient not found');

    const toIsLeadership = toUser.roles.some(
      (r) => r.role.name === 'ADMIN' || r.role.name === 'PASTOR',
    );
    const fromIsLeader = ctx.role === 'cellLeader' && branch.leaderUserId === user.userId;
    const fromIsLeadership = isMinistryCellsHubManager(ctx);
    const toIsLeader = branch.leaderUserId === body.toUserId;

    const allowed =
      (fromIsLeader && toIsLeadership) ||
      (fromIsLeadership && toIsLeader);

    if (!allowed) {
      throw new BadRequestException(
        'Messages are only allowed between cell leaders and church admin/pastor',
      );
    }

    const message = await this.prisma.cellMessage.create({
      data: {
        churchId,
        branchId,
        fromUserId: user.userId,
        toUserId: body.toUserId,
        body: body.body.trim(),
      },
      include: {
        fromUser: { select: { id: true, firstName: true, lastName: true } },
        toUser: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    await this.prisma.notification.create({
      data: {
        churchId,
        userId: body.toUserId,
        title: 'Ministry/Cells message',
        body: body.body.trim().slice(0, 200),
        type: 'MINISTRY_CELL_MESSAGE',
        data: { branchId, messageId: message.id },
      },
    });

    return message;
  }

  async markMessageRead(user: AuthUser, churchId: string, messageId: string) {
    const msg = await this.prisma.cellMessage.findFirst({
      where: { id: messageId, churchId, toUserId: user.userId },
    });
    if (!msg) throw new NotFoundException('Message not found');
    await this.prisma.cellMessage.updateMany({
      where: { id: messageId, churchId, toUserId: user.userId },
      data: { readAt: new Date() },
    });
    return this.prisma.cellMessage.findFirstOrThrow({
      where: { id: messageId, churchId, toUserId: user.userId },
    });
  }

  async listReminders(user: AuthUser, churchId: string, branchId?: string) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    const where: Prisma.CellReminderWhereInput = { churchId };
    if (ctx.role === 'cellLeader' && ctx.leaderBranchId) {
      where.OR = [{ branchId: ctx.leaderBranchId }, { branchId: null, userId: user.userId }];
    } else if (branchId) {
      where.branchId = branchId;
    }
    return this.prisma.cellReminder.findMany({
      where,
      orderBy: { remindAt: 'asc' },
      take: 50,
    });
  }

  async createReminder(
    user: AuthUser,
    churchId: string,
    body: {
      branchId?: string;
      userId?: string;
      title: string;
      body?: string;
      remindAt: string;
    },
  ) {
    await this.access.assertLeadership(user, churchId);
    if (body.branchId) {
      const branch = await this.prisma.cellBranch.findFirst({
        where: { id: body.branchId, churchId },
        select: { id: true },
      });
      if (!branch) throw new BadRequestException('Branch not found');
    }
    if (body.userId) {
      const assignee = await this.prisma.user.findFirst({
        where: { id: body.userId, churchId, isActive: true },
        select: { id: true },
      });
      if (!assignee) throw new BadRequestException('User not found');
    }
    return this.prisma.cellReminder.create({
      data: {
        churchId,
        branchId: body.branchId || null,
        userId: body.userId || null,
        title: body.title.trim(),
        body: body.body?.trim() || null,
        remindAt: new Date(body.remindAt),
      },
    });
  }

  async getAnalytics(
    user: AuthUser,
    churchId: string,
    filters: {
      branchId?: string;
      leaderUserId?: string;
      location?: string;
      from?: string;
      to?: string;
      groupBy?: 'branch' | 'zone' | 'district';
      granularity?: 'week' | 'month';
    },
  ) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (!isMinistryCellsHubLeader(ctx)) {
      throw new ForbiddenException('Analytics access required');
    }

    const from = filters.from ? new Date(filters.from) : new Date(Date.now() - 90 * 86400000);
    const to = filters.to ? new Date(filters.to) : new Date();
    if (filters.from && Number.isNaN(from.getTime())) {
      throw new BadRequestException('Invalid from date');
    }
    if (filters.to && Number.isNaN(to.getTime())) {
      throw new BadRequestException('Invalid to date');
    }
    if (from.getTime() > to.getTime()) {
      throw new BadRequestException('from must be on or before to');
    }
    const maxRangeMs = 366 * 2 * 86400000;
    if (to.getTime() - from.getTime() > maxRangeMs) {
      throw new BadRequestException('Date range cannot exceed two years');
    }

    const branchWhere: Prisma.CellBranchWhereInput = { ...this.branchWhere(churchId, ctx) };
    if (filters.branchId) branchWhere.id = filters.branchId;
    if (filters.leaderUserId) branchWhere.leaderUserId = filters.leaderUserId;
    if (filters.location) branchWhere.location = { contains: filters.location, mode: 'insensitive' };

    const branches = await this.prisma.cellBranch.findMany({
      where: branchWhere,
      include: {
        leader: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { members: true } },
      },
    });
    const branchIds = branches.map((b) => b.id);

    const [attendance, reports, incidents, prayers, messages] = await Promise.all([
      this.prisma.cellAttendance.findMany({
        where: { churchId, branchId: { in: branchIds }, weekStart: { gte: from, lte: to } },
        orderBy: { weekStart: 'asc' },
      }),
      this.prisma.cellReport.findMany({
        where: { churchId, branchId: { in: branchIds }, submittedAt: { gte: from, lte: to } },
      }),
      this.prisma.cellIncident.findMany({
        where: { churchId, branchId: { in: branchIds }, createdAt: { gte: from, lte: to } },
      }),
      this.prisma.cellPrayerRequest.findMany({
        where: { churchId, branchId: { in: branchIds }, createdAt: { gte: from, lte: to } },
      }),
      this.prisma.cellMessage.findMany({
        where: { churchId, branchId: { in: branchIds }, createdAt: { gte: from, lte: to } },
      }),
    ]);

    const weeksInRange = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / (7 * 86400000)));

    const branchMetrics = branches.map((b) => {
      const bAttendance = attendance.filter((a) => a.branchId === b.id);
      const bReports = reports.filter((r) => r.branchId === b.id);
      const bIncidents = incidents.filter((i) => i.branchId === b.id);
      const bPrayers = prayers.filter((p) => p.branchId === b.id);
      const bMessages = messages.filter((m) => m.branchId === b.id);
      const avgAttendance =
        bAttendance.length > 0
          ? bAttendance.reduce((s, a) => s + a.presentCount, 0) / bAttendance.length
          : 0;
      const reportCompliance = Math.min(100, Math.round((bReports.length / weeksInRange) * 100));

      return {
        branchId: b.id,
        name: b.name,
        location: b.location,
        memberCount: b._count.members,
        leader: b.leader
          ? `${b.leader.firstName} ${b.leader.lastName}`.trim()
          : null,
        avgAttendance: Math.round(avgAttendance * 10) / 10,
        reportCount: bReports.length,
        reportCompliance,
        incidentCount: bIncidents.length,
        openIncidents: bIncidents.filter((i) => i.status === 'OPEN' || i.status === 'REVIEWING').length,
        prayerCount: bPrayers.length,
        messageCount: bMessages.length,
      };
    });

    const groupBy = filters.groupBy ?? 'branch';
    const granularity = filters.granularity ?? 'week';
    let orgMonthlyAttendance:
      | {
          groupBy: 'zone' | 'district';
          granularity: 'month';
          rows: ReturnType<typeof buildOrgMonthlyAttendanceRows>;
        }
      | undefined;

    if (
      ctx.orgHierarchyEnabled &&
      granularity === 'month' &&
      (groupBy === 'zone' || groupBy === 'district')
    ) {
      const orgUnits = await this.prisma.cellOrgUnit.findMany({
        where: { churchId, levelKey: { in: ['PROVINCE', 'DISTRICT', 'ZONE'] } },
        select: { id: true, name: true, levelKey: true, parentId: true },
      });
      const branchZoneById = new Map<string, string | null>(
        branches.map((b) => [b.id, b.zoneOrgUnitId]),
      );
      orgMonthlyAttendance = {
        groupBy,
        granularity: 'month',
        rows: buildOrgMonthlyAttendanceRows({
          groupBy,
          orgUnits,
          branchZoneById,
          branchIdsInScope: new Set(branchIds),
          attendance: attendance.map((a) => ({
            branchId: a.branchId,
            presentCount: a.presentCount,
            meetingDate: a.meetingDate,
            weekStart: a.weekStart,
          })),
        }),
      };
    }

    return {
      from,
      to,
      totals: {
        branches: branches.length,
        members: branches.reduce((s, b) => s + b._count.members, 0),
        reports: reports.length,
        incidents: incidents.length,
        prayers: prayers.length,
        messages: messages.length,
      },
      attendanceTrend: attendance.map((a) => ({
        branchId: a.branchId,
        weekStart: a.weekStart,
        presentCount: a.presentCount,
      })),
      branchMetrics,
      orgMonthlyAttendance,
    };
  }

  /**
   * Email a filtered analytics report (branch comparison + totals) to
   * one Admin + one Pastor, and the requesting user when not already included.
   */
  async emailAnalyticsReport(
    user: AuthUser,
    churchId: string,
    filters: {
      branchId?: string;
      location?: string;
      from?: string;
      to?: string;
    },
  ) {
    const data = await this.getAnalytics(user, churchId, filters);
    const church = await this.prisma.church.findFirst({
      where: { id: churchId },
      select: { name: true },
    });
    const churchName = church?.name ?? 'Church';
    const fromLabel =
      data.from instanceof Date
        ? data.from.toISOString().slice(0, 10)
        : String(filters.from ?? '');
    const toLabel =
      data.to instanceof Date
        ? data.to.toISOString().slice(0, 10)
        : String(filters.to ?? '');
    const rangeLabel = `${fromLabel} → ${toLabel}`;
    const subject = `${churchName} — Ministry/Cells analytics (${rangeLabel})`;

    const branchFilterLabel = filters.branchId
      ? data.branchMetrics.find((m) => m.branchId === filters.branchId)?.name ??
        'Selected branch'
      : 'All branches';
    const locationFilterLabel = filters.location?.trim() || 'All locations';
    const filterBits = `Branch: ${branchFilterLabel} · Location: ${locationFilterLabel}`;

    const totalsLine = Object.entries(data.totals)
      .map(([k, v]) => `${k}: ${v}`)
      .join(' · ');

    const tableRows = data.branchMetrics
      .map(
        (m) =>
          `<tr>
            <td style="padding:8px;border:1px solid #ddd">${escapeHtml(m.name)}</td>
            <td style="padding:8px;border:1px solid #ddd">${escapeHtml(m.leader ?? '—')}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:right">${m.memberCount}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:right">${m.avgAttendance}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:right">${m.reportCompliance}%</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:right">${m.incidentCount}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:right">${m.prayerCount}</td>
            <td style="padding:8px;border:1px solid #ddd">${escapeHtml(m.location ?? '—')}</td>
          </tr>`,
      )
      .join('');

    const html = `
      <p>Ministry/Cells analytics for <strong>${escapeHtml(churchName)}</strong>.</p>
      <p style="color:#555;font-size:13px">Range: ${escapeHtml(rangeLabel)}<br/>${escapeHtml(filterBits)}<br/>${escapeHtml(totalsLine)}</p>
      <table style="border-collapse:collapse;width:100%;font-family:sans-serif;font-size:13px">
        <thead>
          <tr style="background:#f5f5f5">
            <th style="padding:8px;border:1px solid #ddd;text-align:left">Branch</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:left">Leader</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Members</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Avg att.</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Compliance</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Incidents</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:right">Prayers</th>
            <th style="padding:8px;border:1px solid #ddd;text-align:left">Location</th>
          </tr>
        </thead>
        <tbody>
          ${
            tableRows ||
            `<tr><td colspan="8" style="padding:8px;border:1px solid #ddd">No branches in this filter</td></tr>`
          }
        </tbody>
      </table>
      <p style="color:#666;font-size:12px;margin-top:16px">Generated from Church Hub Ministry/Cells Analytics.</p>
    `;

    const text = [
      `Ministry/Cells analytics for ${churchName}`,
      `Range: ${rangeLabel}`,
      filterBits,
      totalsLine,
      '',
      'Branch | Leader | Members | Avg att. | Compliance | Incidents | Prayers | Location',
      ...data.branchMetrics.map(
        (m) =>
          `${m.name} | ${m.leader ?? '—'} | ${m.memberCount} | ${m.avgAttendance} | ${m.reportCompliance}% | ${m.incidentCount} | ${m.prayerCount} | ${m.location ?? '—'}`,
      ),
    ].join('\n');

    type AnalyticsRecipient = {
      id: string;
      email: string;
      phone?: string | null;
      role: 'ADMIN' | 'PASTOR' | 'REQUESTER';
    };
    const leadership = await findOneAdminAndOnePastor(this.prisma, churchId);
    const recipients: AnalyticsRecipient[] = [...leadership];
    const already = new Set(recipients.map((r) => r.email.toLowerCase()));
    const me = await this.prisma.user.findFirst({
      where: { id: user.userId, churchId, isActive: true },
      select: { id: true, email: true, phone: true },
    });
    if (me?.email && !already.has(me.email.toLowerCase())) {
      recipients.push({
        id: me.id,
        email: me.email,
        phone: me.phone,
        role: 'REQUESTER',
      });
    }

    let emailed = 0;
    for (const recipient of recipients) {
      await this.email.send({
        to: recipient.email,
        subject,
        body: text,
        html,
        churchId,
        purpose: 'reports',
      });
      await this.prisma.notification.create({
        data: {
          churchId,
          userId: recipient.id,
          title: subject,
          body: text.slice(0, 2000),
          type: 'DEPARTMENT_WEEKLY_REPORT',
          data: {
            analyticsReport: true,
            from: fromLabel,
            to: toLabel,
            role: recipient.role,
          } as Prisma.InputJsonValue,
        },
      });
      emailed++;
    }

    return {
      rangeLabel,
      branches: data.branchMetrics.length,
      recipients: recipients.map((r) => ({ role: r.role, email: r.email })),
      emailed,
    };
  }

  async listAvailableMembers(
    user: AuthUser,
    churchId: string,
    branchId?: string,
    search?: string,
  ) {
    await this.access.assertCanAccess(user, churchId);
    const viewer = await this.memberPrivacy.resolveViewerFromDb(user, churchId);
    const assignedElsewhere = await this.prisma.cellBranchMember.findMany({
      where: branchId ? { churchId, NOT: { branchId } } : { churchId },
      select: { memberId: true },
    });
    const excludeIds = assignedElsewhere.map((a) => a.memberId);
    const q = search?.trim();
    // Ops roles: name-only search (never email). Leadership may still search name.
    const nameFilter = q
      ? {
          OR: [
            { firstName: { contains: q, mode: 'insensitive' as const } },
            { lastName: { contains: q, mode: 'insensitive' as const } },
            ...(viewer.isLeadership
              ? [{ email: { contains: q, mode: 'insensitive' as const } }]
              : []),
          ],
        }
      : {};
    const rows = await this.prisma.member.findMany({
      where: {
        churchId,
        ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
        ...nameFilter,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        status: true,
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
    return this.memberPrivacy.projectMemberList(
      churchId,
      viewer,
      rows as unknown as Record<string, unknown>[],
    );
  }

  /**
   * Eligible cell ministers for assign UI (legacy list — no search term).
   * Active users with a member profile, excluding ministers on other cells and all branch deputies.
   */
  async listLeaderCandidates(user: AuthUser, churchId: string) {
    await this.access.assertLeadership(user, churchId);
    const excluded = await this.cellLeadershipExcludedUserIds(churchId, {});
    return this.prisma.user.findMany({
      where: {
        churchId,
        isActive: true,
        member: { isNot: null },
        ...(excluded.size > 0 ? { id: { notIn: [...excluded] } } : {}),
      },
      select: { id: true, firstName: true, lastName: true, email: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
  }

  /** Searchable autosuggest pool for cell minister assignment. */
  async listCellMinisterCandidates(
    user: AuthUser,
    churchId: string,
    query: { search?: string; excludeBranchId?: string; includeUserId?: string },
  ) {
    await this.access.assertLeadership(user, churchId);
    const excluded = await this.cellLeadershipExcludedUserIds(churchId, {
      excludeBranchId: query.excludeBranchId,
    });
    const q = (query.search?.trim() ?? '').slice(0, 80);
    const tokens = q.split(/\s+/).filter((t) => t.length > 0);
    const memberRows =
      tokens.length >= 1 && q.length >= 2
        ? await this.prisma.member.findMany({
            where: {
              churchId,
              deletedAt: null,
              AND: tokens.map((token) => ({
                OR: [
                  { firstName: { contains: token, mode: 'insensitive' } },
                  { lastName: { contains: token, mode: 'insensitive' } },
                  { email: { contains: token, mode: 'insensitive' } },
                  { workEmail: { contains: token, mode: 'insensitive' } },
                  { phone: { contains: token, mode: 'insensitive' } },
                  { cellPhone: { contains: token, mode: 'insensitive' } },
                ],
              })),
            },
            select: {
              id: true,
              userId: true,
              firstName: true,
              lastName: true,
              email: true,
              workEmail: true,
              user: { select: { id: true, isActive: true } },
            },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
            take: 60,
          })
        : [];

    const rows = memberRows
      .filter((m) => {
        if (m.userId && (!m.user || !m.user.isActive)) return false;
        if (m.userId && excluded.has(m.userId)) return false;
        return true;
      })
      .slice(0, 40)
      .map((m) => {
        const email = (m.email ?? m.workEmail)?.trim() ?? null;
        const userId = m.userId ?? null;
        return {
          memberId: m.id,
          userId,
          id: userId ?? m.id,
          firstName: m.firstName,
          lastName: m.lastName,
          email: email ?? '',
          needsLogin: !userId,
        };
      });

    const includeId = query.includeUserId?.trim();
    if (includeId && !rows.some((r) => r.userId === includeId || r.id === includeId)) {
      const extraUser = await this.prisma.user.findFirst({
        where: { id: includeId, churchId, isActive: true, member: { isNot: null } },
        select: { id: true, firstName: true, lastName: true, email: true, member: { select: { id: true } } },
      });
      if (
        extraUser?.member &&
        (await this.mayIncludeCellMinisterCandidate(churchId, includeId, excluded, query.excludeBranchId))
      ) {
        const extra = {
          memberId: extraUser.member.id,
          userId: extraUser.id,
          id: extraUser.id,
          firstName: extraUser.firstName,
          lastName: extraUser.lastName,
          email: extraUser.email ?? '',
          needsLogin: false,
        };
        return [extra, ...rows];
      }
    }
    return rows;
  }

  async provisionCellLeadershipMemberLogin(
    user: AuthUser,
    churchId: string,
    memberId: string,
  ) {
    await this.access.assertLeadership(user, churchId);
    await this.assertMemberEligibleForCellLeadership(churchId, memberId);
    const result = await resolveUserIdForCellMinisterMember(this.prisma, churchId, memberId);
    await this.assertLeaderAvailable(churchId, result.userId);
    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_LEADERSHIP_LOGIN_PROVISIONED',
      targetType: 'Member',
      targetId: memberId,
      metadata: { userId: result.userId, createdUser: result.createdUser },
    });
    return { userId: result.userId, createdUser: result.createdUser };
  }

  /** includeUserId may only surface the current minister for the branch being edited. */
  private async mayIncludeCellMinisterCandidate(
    churchId: string,
    userId: string,
    excluded: Set<string>,
    excludeBranchId?: string,
  ): Promise<boolean> {
    if (!excluded.has(userId)) return true;
    if (!excludeBranchId) return false;
    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: excludeBranchId, churchId, leaderUserId: userId },
      select: { id: true },
    });
    return Boolean(branch);
  }

  /** Users who already hold branch cell leadership roles — excluded from minister pickers. */
  private async cellLeadershipExcludedUserIds(
    churchId: string,
    opts: { excludeBranchId?: string },
  ): Promise<Set<string>> {
    const excluded = new Set<string>();
    const branches = await this.prisma.cellBranch.findMany({
      where: { churchId, leaderUserId: { not: null } },
      select: { id: true, leaderUserId: true },
    });
    for (const row of branches) {
      if (!row.leaderUserId) continue;
      if (opts.excludeBranchId && row.id === opts.excludeBranchId) continue;
      excluded.add(row.leaderUserId);
    }
    const deputies = await this.prisma.cellLeadershipDeputy.findMany({
      where: {
        churchId,
        scope: 'BRANCH',
        role: { in: ['ASSISTANT', 'SECRETARY'] },
      },
      select: { userId: true },
    });
    for (const d of deputies) excluded.add(d.userId);
    return excluded;
  }

  async listLeadershipContacts(user: AuthUser, churchId: string, branchId: string) {
    await this.access.assertBranchAccess(user, churchId, branchId);
    const branch = await this.getBranchOrThrow(churchId, branchId);
    const leaders = await this.prisma.user.findMany({
      where: {
        churchId,
        roles: { some: { role: { name: { in: ['ADMIN', 'PASTOR'] } } } },
        isActive: true,
      },
      select: { id: true, firstName: true, lastName: true, email: true },
    });
    return {
      leaderUserId: branch.leaderUserId,
      leadershipContacts: leaders,
    };
  }

  private async getBranchOrThrow(churchId: string, branchId: string) {
    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
    });
    if (!branch) throw new NotFoundException('Branch not found');
    return branch;
  }

  private async assertMemberEligibleForCellLeadership(churchId: string, memberId: string) {
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, churchId, deletedAt: null },
      select: { id: true, userId: true, email: true, workEmail: true },
    });
    if (!member) throw new NotFoundException('Member not found');

    const email = (member.email ?? member.workEmail)?.trim().toLowerCase();
    if (!email) {
      throw new BadRequestException(
        'Email is required on the member profile to assign a cell minister login',
      );
    }

    if (member.userId) {
      await this.assertLeaderAvailable(churchId, member.userId);
      return;
    }

    const existingUser = await this.prisma.user.findFirst({
      where: { email, churchId, isActive: true },
      select: { id: true },
    });
    if (existingUser) {
      await this.assertLeaderAvailable(churchId, existingUser.id);
    }
  }

  private async assertLeaderAvailable(
    churchId: string,
    leaderUserId: string,
    excludeBranchId?: string,
  ) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: leaderUserId,
        churchId,
        isActive: true,
        member: { isNot: null },
      },
    });
    if (!user) {
      throw new BadRequestException(
        'Cell minister must be an active user with a congregant profile linked to their login.',
      );
    }
    const taken = await this.prisma.cellBranch.findFirst({
      where: {
        churchId,
        leaderUserId,
        ...(excludeBranchId ? { id: { not: excludeBranchId } } : {}),
      },
      select: { id: true, name: true },
    });
    if (taken) {
      throw new BadRequestException(
        `This person already leads cell “${taken.name}”. Each minister may lead only one cell.`,
      );
    }
    const deputy = await this.prisma.cellLeadershipDeputy.findFirst({
      where: {
        churchId,
        userId: leaderUserId,
        scope: 'BRANCH',
        role: { in: ['ASSISTANT', 'SECRETARY'] },
      },
      select: { role: true },
    });
    if (deputy) {
      throw new BadRequestException(
        'This person is already a cell Assistant or Secretary and cannot be assigned as cell minister.',
      );
    }
  }

  private async sendCellMinisterWelcome(churchId: string, userId: string, cellName: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, churchId },
      select: {
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        mustChangePassword: true,
        lastLoginAt: true,
      },
    });
    if (!user?.email) return;

    const needsPasswordSetup =
      user.mustChangePassword || user.lastLoginAt == null;

    let setPasswordUrl = '';
    if (needsPasswordSetup) {
      try {
        setPasswordUrl = await this.auth.createPasswordSetupLink(userId);
      } catch (err) {
        this.logger.warn(
          `Password setup link failed for cell minister ${user.email}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    try {
      const church = await this.prisma.church.findUnique({
        where: { id: churchId },
        select: { name: true, slug: true },
      });
      const appUrl =
        process.env.APP_URL ??
        process.env.NEXT_PUBLIC_APP_URL ??
        process.env.WEB_APP_URL ??
        'http://localhost:3001';
      const signIn =
        church?.slug != null ? signInUrl(appUrl, { church: church.slug }) : signInUrl(appUrl);
      const hasLink = Boolean(setPasswordUrl);
      const setPasswordBlock = hasLink
        ? `<p style="margin:0;"><a href="${setPasswordUrl}" style="display:inline-block;background:#1e3a5f;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600;">Set your password</a></p>
<p style="margin:12px 0 0;font-size:12px;color:#94a3b8;word-break:break-all;">Or copy this link:<br/>${setPasswordUrl}</p>`
        : `<p style="margin:0;font-size:13px;color:#64748b;">Sign in with your existing ChurchHub password.</p>`;

      const rendered = await this.emailTemplates.render(churchId, 'CELL_MINISTER_WELCOME', {
        churchName: church?.name ?? 'Your church',
        cellName,
        firstName: user.firstName,
        lastName: user.lastName,
        fullName: `${user.firstName} ${user.lastName}`.trim(),
        email: user.email,
        signInUrl: signIn,
        setPasswordUrl:
          setPasswordUrl || 'Contact your church admin if you need a password reset.',
        passwordSetupBlurb: hasLink
          ? 'For security, we do not send passwords by email. Use the secure link below to choose your password (expires in 45 minutes).'
          : 'Your ChurchHub login is ready — use the password you already set.',
        setPasswordBlock,
      });
      const plain = rendered.bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      await this.email.send({
        to: user.email,
        subject: rendered.subject,
        body: plain,
        html: rendered.bodyHtml,
        churchId,
        purpose: 'onboarding',
      });
      const waBody = hasLink
        ? `${rendered.subject}\n\nHi ${user.firstName}, you are Cell Minister for ${cellName}. Check your email for a one-time set-password link (expires in 45 minutes).`
        : `${rendered.subject}\n\nHi ${user.firstName}, you are Cell Minister for ${cellName}. Sign in with your existing ChurchHub password.`;
      await trySendWhatsApp(this.sms, this.logger, {
        to: user.phone,
        body: waBody,
        churchId,
        label: 'Cell minister welcome',
      });
      await this.prisma.notification.create({
        data: {
          churchId,
          userId,
          title: rendered.subject,
          body: plain.slice(0, 2000),
          type: 'GENERAL',
          data: { kind: 'CELL_MINISTER_WELCOME', cellName },
        },
      });
    } catch (err) {
      this.logger.warn(
        `Cell minister welcome email failed for ${user.email}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  private async resolveProvinceIdForPostcode(
    churchId: string,
    postcode: string,
  ): Promise<string | null> {
    const provinces = await this.prisma.cellProvince.findMany({
      where: { churchId },
      select: {
        id: true,
        postcodes: { select: { postcodeNormalized: true } },
      },
    });
    return findMatchingProvinceId(
      postcode,
      provinces.map((p) => ({
        id: p.id,
        postcodes: p.postcodes.map((c) => c.postcodeNormalized),
      })),
    );
  }

  private async recomputeBranchProvinces(churchId: string) {
    const [provinces, branches] = await Promise.all([
      this.prisma.cellProvince.findMany({
        where: { churchId },
        select: {
          id: true,
          postcodes: { select: { postcodeNormalized: true } },
        },
      }),
      this.prisma.cellBranch.findMany({
        where: { churchId },
        select: { id: true, postcode: true, provinceId: true },
      }),
    ]);
    const mapped = provinces.map((p) => ({
      id: p.id,
      postcodes: p.postcodes.map((c) => c.postcodeNormalized),
    }));
    for (const branch of branches) {
      const provinceId = branch.postcode
        ? findMatchingProvinceId(branch.postcode, mapped)
        : null;
      if (provinceId !== branch.provinceId) {
        await this.prisma.cellBranch.update({
          where: { id: branch.id },
          data: { provinceId },
        });
      }
    }
  }

  private async assertProvincialLeaderUser(
    churchId: string,
    leaderUserId: string,
    excludeProvinceId?: string,
  ) {
    await assertProvincialLeaderEligible(this.prisma, churchId, leaderUserId, excludeProvinceId);
  }

  private async assertExclusiveOrgLeader(
    churchId: string,
    userId: string,
    opts?: { excludeUnitId?: string; excludeProvinceId?: string | null },
  ) {
    const existing = await this.prisma.cellOrgUnit.findFirst({
      where: {
        churchId,
        leaderUserId: userId,
        ...(opts?.excludeUnitId ? { id: { not: opts.excludeUnitId } } : {}),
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
        ...(opts?.excludeProvinceId ? { id: { not: opts.excludeProvinceId } } : {}),
      },
      select: { id: true, name: true },
    });
    if (provinceLead) {
      throw new BadRequestException(`User already leads province ${provinceLead.name}`);
    }
  }

  private async auditOrgMinisterReplacement(
    churchId: string,
    actorId: string,
    meta: {
      level: 'province' | 'district' | 'zone';
      unitId: string;
      formerLeaderId: string;
      replacementUserId: string;
    },
  ) {
    await this.securityAudit.append({
      churchId,
      actorId,
      action: 'STAFF_ROLE_CHANGED',
      targetType: 'User',
      targetId: meta.formerLeaderId,
      metadata: {
        kind: 'CELL_ORG_MINISTER_REPLACED',
        level: meta.level,
        unitId: meta.unitId,
        replacementUserId: meta.replacementUserId,
      },
    });
    await this.securityAudit.append({
      churchId,
      actorId,
      action: 'STAFF_ROLE_CHANGED',
      targetType: 'User',
      targetId: meta.replacementUserId,
      metadata: {
        kind: 'CELL_ORG_MINISTER_ASSIGNED',
        level: meta.level,
        unitId: meta.unitId,
        previousLeaderUserId: meta.formerLeaderId,
      },
    });
  }

  private serializeProvince(
    p: Prisma.CellProvinceGetPayload<{
      include: {
        leader: {
          select: { id: true; firstName: true; lastName: true; email: true; phone: true };
        };
        postcodes: true;
        _count: { select: { branches: true } };
      };
    }>,
  ) {
    return {
      id: p.id,
      name: p.name,
      postcodes: p.postcodes.map((c) => c.postcodeNormalized),
      branchCount: p._count.branches,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      assignedAt: p.createdAt,
      leader: {
        id: p.leader.id,
        name: `${p.leader.firstName} ${p.leader.lastName}`.trim(),
        email: p.leader.email,
        phone: p.leader.phone,
      },
    };
  }

  async listProvinces(user: AuthUser, churchId: string) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    const scopeRole = hubScopeRole(ctx);
    const provinceIds = Array.from(
      new Set([
        ...(ctx.leaderProvinceId ? [ctx.leaderProvinceId] : []),
        ...ctx.deputyProvinceIds,
      ]),
    );
    const hubProvinceIds =
      scopeRole === 'districtLeader' || scopeRole === 'zonalLeader'
        ? ctx.leaderProvinceId
          ? [ctx.leaderProvinceId]
          : []
        : provinceIds;
    const where =
      (scopeRole === 'provincialLeader' ||
        scopeRole === 'districtLeader' ||
        scopeRole === 'zonalLeader') &&
      hubProvinceIds.length
        ? { churchId, id: hubProvinceIds.length === 1 ? hubProvinceIds[0] : { in: hubProvinceIds } }
        : { churchId };
    const rows = await this.prisma.cellProvince.findMany({
      where,
      include: {
        leader: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        postcodes: { orderBy: { postcodeNormalized: 'asc' } },
        _count: { select: { branches: true } },
      },
      orderBy: { name: 'asc' },
    });
    return Promise.all(
      rows.map(async (p) => ({
        ...this.serializeProvince(p),
        deputies: await this.listDeputiesForScope(churchId, { provinceId: p.id }),
      })),
    );
  }

  async createProvince(
    user: AuthUser,
    churchId: string,
    body: { name: string; leaderUserId: string; postcodes: string[] },
  ) {
    await this.access.assertLeadership(user, churchId);
    const name = body.name?.trim();
    if (!name) throw new BadRequestException('Province name is required');
    if (!body.leaderUserId) throw new BadRequestException('Province leader is required');
    const postcodes = normalizeCoveragePostcodes(body.postcodes ?? []);
    await this.assertProvincialLeaderUser(churchId, body.leaderUserId);

    const conflicting = await this.prisma.cellProvincePostcode.findMany({
      where: { churchId, postcodeNormalized: { in: postcodes } },
      select: { postcodeNormalized: true },
    });
    if (conflicting.length) {
      throw new BadRequestException(
        `Postcode(s) already used by another province: ${conflicting
          .map((c) => c.postcodeNormalized)
          .join(', ')}`,
      );
    }

    const created = await this.prisma.cellProvince.create({
      data: {
        churchId,
        name,
        leaderUserId: body.leaderUserId,
        postcodes: {
          create: postcodes.map((postcodeNormalized) => ({
            churchId,
            postcodeNormalized,
          })),
        },
      },
      include: {
        leader: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        postcodes: { orderBy: { postcodeNormalized: 'asc' } },
        _count: { select: { branches: true } },
      },
    });
    await this.recomputeBranchProvinces(churchId);
    await syncWsfOrgMinisterRolesForUser(this.prisma, churchId, body.leaderUserId);
    await revokeRefreshTokensForUser(this.prisma, body.leaderUserId);
    return this.serializeProvince(created);
  }

  async updateProvince(
    user: AuthUser,
    churchId: string,
    provinceId: string,
    body: {
      name?: string;
      leaderUserId?: string;
      postcodes?: string[];
      leaderPhone?: string | null;
    },
  ) {
    await this.access.assertLeadership(user, churchId);
    const existing = await this.prisma.cellProvince.findFirst({
      where: { id: provinceId, churchId },
    });
    if (!existing) throw new NotFoundException('Province not found');

    if (body.leaderUserId && body.leaderUserId !== existing.leaderUserId) {
      await this.assertProvincialLeaderUser(churchId, body.leaderUserId, provinceId);
    }

    let postcodes: string[] | undefined;
    if (body.postcodes !== undefined) {
      postcodes = normalizeCoveragePostcodes(body.postcodes);
      const conflicting = await this.prisma.cellProvincePostcode.findMany({
        where: {
          churchId,
          postcodeNormalized: { in: postcodes },
          NOT: { provinceId },
        },
        select: { postcodeNormalized: true },
      });
      if (conflicting.length) {
        throw new BadRequestException(
          `Postcode(s) already used by another province: ${conflicting
            .map((c) => c.postcodeNormalized)
            .join(', ')}`,
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (postcodes) {
        await tx.cellProvincePostcode.deleteMany({ where: { provinceId } });
        await tx.cellProvincePostcode.createMany({
          data: postcodes.map((postcodeNormalized) => ({
            churchId,
            provinceId,
            postcodeNormalized,
          })),
        });
      }
      const provOk = await tx.cellProvince.updateMany({
        where: { id: provinceId, churchId },
        data: {
          name: body.name?.trim() || undefined,
          leaderUserId: body.leaderUserId || undefined,
        },
      });
      if (provOk.count !== 1) throw new NotFoundException('Province not found');
      if (body.leaderPhone !== undefined) {
        const leaderId = body.leaderUserId || existing.leaderUserId;
        if (!leaderId) throw new BadRequestException('Province has no leader to update');
        const phone = parseOptionalFlexiblePhoneOrThrow(body.leaderPhone, 'Leader phone');
        const userOk = await tx.user.updateMany({
          where: { id: leaderId, churchId },
          data: { phone: phone ?? null },
        });
        if (userOk.count !== 1) throw new NotFoundException('Leader user not found');
      }
    });

    await this.recomputeBranchProvinces(churchId);

    if (body.leaderUserId && body.leaderUserId !== existing.leaderUserId) {
      if (existing.leaderUserId) {
        await syncWsfOrgMinisterRolesForUser(this.prisma, churchId, existing.leaderUserId);
        await revokeRefreshTokensForUser(this.prisma, existing.leaderUserId);
      }
      await syncWsfOrgMinisterRolesForUser(this.prisma, churchId, body.leaderUserId);
      await revokeRefreshTokensForUser(this.prisma, body.leaderUserId);
    }

    const updated = await this.prisma.cellProvince.findFirstOrThrow({
      where: { id: provinceId },
      include: {
        leader: {
          select: { id: true, firstName: true, lastName: true, email: true, phone: true },
        },
        postcodes: { orderBy: { postcodeNormalized: 'asc' } },
        _count: { select: { branches: true } },
      },
    });
    return this.serializeProvince(updated);
  }

  async deleteProvince(user: AuthUser, churchId: string, provinceId: string) {
    await this.access.assertLeadership(user, churchId);
    const existing = await this.prisma.cellProvince.findFirst({
      where: { id: provinceId, churchId },
    });
    if (!existing) throw new NotFoundException('Province not found');
    const formerLeaderId = existing.leaderUserId;
    await this.prisma.cellProvince.deleteMany({ where: { id: provinceId, churchId } });
    if (formerLeaderId) {
      await syncWsfOrgMinisterRolesForUser(this.prisma, churchId, formerLeaderId);
      await revokeRefreshTokensForUser(this.prisma, formerLeaderId);
    }
    return { ok: true };
  }

  async replaceOrgMinister(
    user: AuthUser,
    churchId: string,
    level: 'province' | 'district' | 'zone',
    id: string,
    replacementUserId: string,
  ) {
    await this.access.assertLeadership(user, churchId);

    const replacement = await this.prisma.user.findFirst({
      where: { id: replacementUserId, churchId, isActive: true },
      select: { id: true },
    });
    if (!replacement) throw new BadRequestException('Replacement minister not found');

    const orgLevelKey =
      level === 'province' ? 'PROVINCE' : level === 'district' ? 'DISTRICT' : 'ZONE';

    if (level === 'province') {
      const province = await this.prisma.cellProvince.findFirst({
        where: { id, churchId },
        select: { id: true, name: true, leaderUserId: true },
      });
      if (province) {
        if (!province.leaderUserId) {
          throw new BadRequestException('This province has no minister to replace');
        }
        if (province.leaderUserId === replacementUserId) {
          throw new BadRequestException('Choose a different person to replace this provincial minister');
        }
        const formerLeaderId = province.leaderUserId;
        await this.assertExclusiveOrgLeader(churchId, replacementUserId, {
          excludeProvinceId: province.id,
        });
        await this.updateProvince(user, churchId, province.id, {
          leaderUserId: replacementUserId,
        });
        await this.prisma.cellOrgUnit.updateMany({
          where: { churchId, cellProvinceId: province.id, levelKey: 'PROVINCE' },
          data: { leaderUserId: replacementUserId },
        });
        if (formerLeaderId) {
          await this.auditOrgMinisterReplacement(churchId, user.userId, {
            level,
            unitId: province.id,
            formerLeaderId,
            replacementUserId,
          });
        }
        return { ok: true };
      }
    }

    const unit = await this.prisma.cellOrgUnit.findFirst({
      where: { id, churchId, levelKey: orgLevelKey },
      select: { id: true, name: true, leaderUserId: true, cellProvinceId: true },
    });
    if (!unit) throw new NotFoundException('Minister assignment not found');
    if (!unit.leaderUserId) {
      throw new BadRequestException('This unit has no minister to replace');
    }
    if (unit.leaderUserId === replacementUserId) {
      throw new BadRequestException('Choose a different person to replace this minister');
    }

    await this.assertExclusiveOrgLeader(churchId, replacementUserId, {
      excludeUnitId: unit.id,
      excludeProvinceId: unit.cellProvinceId,
    });

    if (level === 'province') {
      await this.assertProvincialLeaderUser(
        churchId,
        replacementUserId,
        unit.cellProvinceId ?? undefined,
      );
    } else if (level === 'district') {
      await assertDistrictLeaderEligible(this.prisma, churchId, replacementUserId);
    } else {
      await assertZonalLeaderEligible(this.prisma, churchId, replacementUserId);
    }

    const formerLeaderId = unit.leaderUserId;
    if (level === 'province' && unit.cellProvinceId) {
      await this.updateProvince(user, churchId, unit.cellProvinceId, {
        leaderUserId: replacementUserId,
      });
    }

    const updated = await this.prisma.cellOrgUnit.updateMany({
      where: { id: unit.id, churchId },
      data: { leaderUserId: replacementUserId },
    });
    if (updated.count !== 1) throw new NotFoundException('Minister assignment not found');

    await syncWsfOrgMinisterRolesForUser(this.prisma, churchId, formerLeaderId);
    await revokeRefreshTokensForUser(this.prisma, formerLeaderId);
    await syncWsfOrgMinisterRolesForUser(this.prisma, churchId, replacementUserId);
    await revokeRefreshTokensForUser(this.prisma, replacementUserId);

    if (formerLeaderId) {
      await this.auditOrgMinisterReplacement(churchId, user.userId, {
        level,
        unitId: unit.id,
        formerLeaderId,
        replacementUserId,
      });
    }

    return { ok: true };
  }

  private async listWsfOrgMinisterRoleCandidates(
    user: AuthUser,
    churchId: string,
    roleNames: readonly string[],
    opts?: { excludeOrgUnitId?: string; excludeProvinceId?: string; includeUserId?: string },
  ) {
    await this.access.assertLeadership(user, churchId);

    const orgLeaders = await this.prisma.cellOrgUnit.findMany({
      where: {
        churchId,
        leaderUserId: { not: null },
        ...(opts?.excludeOrgUnitId ? { NOT: { id: opts.excludeOrgUnitId } } : {}),
      },
      select: { leaderUserId: true },
    });
    const provinceLeaders = await this.prisma.cellProvince.findMany({
      where: {
        churchId,
        ...(opts?.excludeProvinceId ? { NOT: { id: opts.excludeProvinceId } } : {}),
      },
      select: { leaderUserId: true },
    });
    const taken = new Set([
      ...orgLeaders.map((u) => u.leaderUserId!),
      ...provinceLeaders.map((p) => p.leaderUserId),
    ]);

    const users = await this.prisma.user.findMany({
      where: {
        churchId,
        isActive: true,
        roles: {
          some: { role: { name: { in: [...roleNames] } } },
        },
      },
      select: { id: true, firstName: true, lastName: true, email: true, phone: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    const includeUserId = opts?.includeUserId;
    const mapped = users
      .filter((u) => !taken.has(u.id) || u.id === includeUserId)
      .map((u) => ({
        id: u.id,
        name: `${u.firstName} ${u.lastName}`.trim(),
        email: u.email,
        phone: u.phone,
      }));
    if (includeUserId && !mapped.some((u) => u.id === includeUserId)) {
      const extra = await this.prisma.user.findFirst({
        where: { id: includeUserId, churchId, isActive: true },
        select: { id: true, firstName: true, lastName: true, email: true, phone: true },
      });
      if (extra) {
        mapped.unshift({
          id: extra.id,
          name: `${extra.firstName} ${extra.lastName}`.trim(),
          email: extra.email,
          phone: extra.phone,
        });
      }
    }
    return mapped;
  }

  async listProvincialLeaderCandidates(
    user: AuthUser,
    churchId: string,
    excludeProvinceId?: string,
    includeUserId?: string,
  ) {
    return this.listWsfOrgMinisterRoleCandidates(user, churchId, PROVINCIAL_LEADER_ASSIGNABLE_ROLE_NAMES, {
      excludeProvinceId,
      includeUserId,
    });
  }

  async listDistrictMinisterCandidates(
    user: AuthUser,
    churchId: string,
    excludeOrgUnitId?: string,
    includeUserId?: string,
  ) {
    return this.listWsfOrgMinisterRoleCandidates(user, churchId, DISTRICT_LEADER_ASSIGNABLE_ROLE_NAMES, {
      excludeOrgUnitId,
      includeUserId,
    });
  }

  async listZonalMinisterCandidates(
    user: AuthUser,
    churchId: string,
    excludeOrgUnitId?: string,
    includeUserId?: string,
  ) {
    return this.listWsfOrgMinisterRoleCandidates(user, churchId, ZONAL_LEADER_ASSIGNABLE_ROLE_NAMES, {
      excludeOrgUnitId,
      includeUserId,
    });
  }

  async mapBranchToProvince(
    user: AuthUser,
    churchId: string,
    branchId: string,
    provinceId: string,
  ) {
    await this.access.assertLeadership(user, churchId);
    const branch = await this.getBranchOrThrow(churchId, branchId);
    if (!branch.postcode) {
      throw new BadRequestException('Set a postcode on this cell before mapping to a province');
    }
    const province = await this.prisma.cellProvince.findFirst({
      where: { id: provinceId, churchId },
      include: { postcodes: true },
    });
    if (!province) throw new NotFoundException('Province not found');

    const coverage = province.postcodes.map((p) => p.postcodeNormalized);
    if (!cellPostcodeMatchesCoverage(branch.postcode, coverage)) {
      const key = coverageKeyForCell(branch.postcode);
      const owned = await this.prisma.cellProvincePostcode.findFirst({
        where: { churchId, postcodeNormalized: key },
        include: { province: { select: { id: true, name: true } } },
      });
      if (owned && owned.provinceId !== provinceId) {
        throw new BadRequestException(
          `Postcode ${key} already belongs to province "${owned.province.name}". Update that coverage first.`,
        );
      }
      if (!owned) {
        await this.prisma.cellProvincePostcode.create({
          data: {
            churchId,
            provinceId,
            postcodeNormalized: key,
          },
        });
      }
    }

    const ok = await this.prisma.cellBranch.updateMany({
      where: { id: branchId, churchId },
      data: { provinceId },
    });
    if (ok.count !== 1) throw new NotFoundException('Cell branch not found');
    return this.prisma.cellBranch.findFirstOrThrow({
      where: { id: branchId, churchId },
      include: branchInclude,
    });
  }

  async getProvinceAttendanceReport(
    user: AuthUser,
    churchId: string,
    provinceId: string,
    filters: { from?: string; to?: string },
  ) {
    await this.access.assertProvinceLeadership(user, churchId, provinceId);
    const province = await this.prisma.cellProvince.findFirst({
      where: { id: provinceId, churchId },
      include: {
        leader: {
          select: { id: true, firstName: true, lastName: true, email: true, phone: true },
        },
        branches: {
          select: { id: true, name: true, postcode: true, location: true },
          orderBy: { name: 'asc' },
        },
      },
    });
    if (!province) throw new NotFoundException('Province not found');

    const from = filters.from ? new Date(filters.from) : new Date(Date.now() - 90 * 86400000);
    const to = filters.to ? new Date(filters.to) : new Date();
    const branchIds = province.branches.map((b) => b.id);

    const attendance = branchIds.length
      ? await this.prisma.cellAttendance.findMany({
          where: {
            churchId,
            branchId: { in: branchIds },
            weekStart: { gte: from, lte: to },
          },
          include: {
            recordedBy: { select: { id: true, firstName: true, lastName: true } },
          },
          orderBy: { weekStart: 'asc' },
        })
      : [];

    const byBranch = province.branches.map((b) => {
      const rows = attendance.filter((a) => a.branchId === b.id);
      const totals = rows.reduce(
        (acc, r) => ({
          present: acc.present + r.presentCount,
          male: acc.male + r.maleCount,
          female: acc.female + r.femaleCount,
          boys: acc.boys + r.boysCount,
          girls: acc.girls + r.girlsCount,
          testifiers: acc.testifiers + r.testifiersCount,
          firstTimers: acc.firstTimers + r.firstTimersCount,
          weeks: acc.weeks + 1,
        }),
        {
          present: 0,
          male: 0,
          female: 0,
          boys: 0,
          girls: 0,
          testifiers: 0,
          firstTimers: 0,
          weeks: 0,
        },
      );
      return {
        branchId: b.id,
        name: b.name,
        postcode: b.postcode,
        location: b.location,
        weeksRecorded: totals.weeks,
        avgPresent:
          totals.weeks > 0 ? Math.round((totals.present / totals.weeks) * 10) / 10 : 0,
        totals: {
          present: totals.present,
          male: totals.male,
          female: totals.female,
          boys: totals.boys,
          girls: totals.girls,
          testifiers: totals.testifiers,
          firstTimers: totals.firstTimers,
        },
        records: rows.map((r) => ({
          id: r.id,
          weekStart: r.weekStart,
          meetingDate: r.meetingDate,
          presentCount: r.presentCount,
          maleCount: r.maleCount,
          femaleCount: r.femaleCount,
          boysCount: r.boysCount,
          girlsCount: r.girlsCount,
          testifiersCount: r.testifiersCount,
          firstTimersCount: r.firstTimersCount,
          recordedBy: r.recordedBy
            ? {
                id: r.recordedBy.id,
                firstName: r.recordedBy.firstName,
                lastName: r.recordedBy.lastName,
              }
            : null,
        })),
      };
    });

    const provinceTotals = byBranch.reduce(
      (acc, b) => ({
        present: acc.present + b.totals.present,
        male: acc.male + b.totals.male,
        female: acc.female + b.totals.female,
        boys: acc.boys + b.totals.boys,
        girls: acc.girls + b.totals.girls,
        testifiers: acc.testifiers + b.totals.testifiers,
        firstTimers: acc.firstTimers + b.totals.firstTimers,
      }),
      { present: 0, male: 0, female: 0, boys: 0, girls: 0, testifiers: 0, firstTimers: 0 },
    );

    return {
      province: {
        id: province.id,
        name: province.name,
        assignedAt: province.createdAt,
        leader: {
          id: province.leader.id,
          name: `${province.leader.firstName} ${province.leader.lastName}`.trim(),
          email: province.leader.email,
          phone: province.leader.phone,
        },
      },
      from,
      to,
      branchCount: province.branches.length,
      totals: provinceTotals,
      branches: byBranch,
    };
  }
}
