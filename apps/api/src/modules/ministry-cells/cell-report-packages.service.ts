import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ReportPackagePeriodStartSchema,
  ReturnCellReportPackageSchema,
  parseMinistryCellsOrgFromSettings,
  parseReportPackageSlaFromSettings,
  type CellReportPackageDto,
  type CellReportPackageListDto,
} from '@church-hub/shared-types';
import type {
  CellReportPackageLevel,
  CellReportPackagePeriod,
  CellReportPackageStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.module';
import type { AuthUser } from '../auth/current-user.decorator';
import { MinistryCellsAccessService } from './ministry-cells-access.service';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import { hubScopeRole, isMinistryCellsHubLeader } from './cell-hub-scope.util';
import {
  filterOrgUnitsForViewer,
  provinceIdByOrgUnitId,
} from './cell-org-viewer.util';
import {
  endOfQuarterUtc,
  endOfWeekUtc,
  parsePeriodStart,
  startOfQuarterUtc,
  startOfWeekUtc,
} from './cell-report-period.util';
import { CELL_PACKAGE_ROLLUP_FORM_KINDS } from './cell-rollup-report-kinds';
import { buildReportPackageDigestHtml } from './cell-report-package-email.util';
import { EmailAdapter } from '../notifications/adapters/email.adapter';

type SubmitCtx = {
  onBehalf: boolean;
  leaderUserId: string | null;
};

@Injectable()
export class CellReportPackagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MinistryCellsAccessService,
    private readonly securityAudit: SecurityAuditService,
    private readonly email: EmailAdapter,
  ) {}

  private statusDto(status: CellReportPackageStatus): CellReportPackageDto['status'] {
    if (status === 'SUBMITTED') return 'submitted';
    if (status === 'RETURNED') return 'returned';
    return 'draft';
  }

  private levelDto(key: CellReportPackageLevel): 'zone' | 'district' | 'province' {
    if (key === 'ZONE') return 'zone';
    if (key === 'DISTRICT') return 'district';
    return 'province';
  }

  private periodDto(key: CellReportPackagePeriod): 'weekly' | 'quarterly' {
    return key === 'WEEKLY' ? 'weekly' : 'quarterly';
  }

  private async assertOrgEnabled(churchId: string) {
    const church = await this.prisma.church.findFirst({
      where: { id: churchId },
      select: { settings: true },
    });
    const { enabled } = parseMinistryCellsOrgFromSettings(church?.settings);
    if (!enabled) {
      throw new BadRequestException('Org hierarchy must be enabled for report packages');
    }
  }

  private async orgUnit(churchId: string, orgUnitId: string) {
    const unit = await this.prisma.cellOrgUnit.findFirst({
      where: { id: orgUnitId, churchId },
    });
    if (!unit) throw new NotFoundException('Org unit not found');
    return unit;
  }

  private async assertCanSubmit(user: AuthUser, churchId: string, orgUnitId: string): Promise<SubmitCtx> {
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (ctx.role === 'admin' || ctx.role === 'pastor') {
      const unit = await this.orgUnit(churchId, orgUnitId);
      const actingAsLeader = unit.leaderUserId === user.userId;
      return {
        onBehalf: !actingAsLeader,
        leaderUserId: unit.leaderUserId,
      };
    }
    const unit = await this.orgUnit(churchId, orgUnitId);
    const scopeRole = hubScopeRole(ctx);
    if (ctx.isDeputy) {
      throw new ForbiddenException('Deputies cannot submit report packages');
    }
    if (ctx.isOrgAssistant && ctx.leaderOrgUnitId === orgUnitId) {
      if (!unit.leaderUserId) {
        throw new BadRequestException('Org unit has no primary leader to submit on behalf of');
      }
      return { onBehalf: true, leaderUserId: unit.leaderUserId };
    }
    if (ctx.leaderOrgUnitId === orgUnitId && unit.leaderUserId === user.userId) {
      return { onBehalf: false, leaderUserId: unit.leaderUserId };
    }
    if (
      scopeRole === 'zonalLeader' ||
      scopeRole === 'districtLeader' ||
      scopeRole === 'provincialLeader'
    ) {
      if (ctx.leaderOrgUnitId === orgUnitId && unit.leaderUserId === user.userId) {
        return { onBehalf: false, leaderUserId: unit.leaderUserId };
      }
    }
    throw new ForbiddenException('Not allowed to submit for this org unit');
  }

  private async visibleOrgUnitIds(user: AuthUser, churchId: string): Promise<Set<string>> {
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (!isMinistryCellsHubLeader(ctx)) {
      throw new ForbiddenException('Report packages require hub leader access');
    }
    const units = await this.prisma.cellOrgUnit.findMany({
      where: { churchId },
      select: { id: true, parentId: true, cellProvinceId: true },
    });
    const provBy = provinceIdByOrgUnitId(units);
    const visible = filterOrgUnitsForViewer(ctx, units, provBy);
    return new Set(visible.map((u) => u.id));
  }

  private async assertPackageReadable(user: AuthUser, churchId: string, packageId: string) {
    const visible = await this.visibleOrgUnitIds(user, churchId);
    const pkg = await this.prisma.cellReportPackage.findFirst({
      where: { id: packageId, churchId },
    });
    if (!pkg) throw new NotFoundException('Report package not found');
    if (!visible.has(pkg.orgUnitId)) {
      throw new ForbiddenException('Report package is outside your scope');
    }
    return pkg;
  }

  private async usedBranchReportIds(churchId: string, reportIds: string[]): Promise<Set<string>> {
    if (!reportIds.length) return new Set();
    const rows = await this.prisma.cellReportPackageItem.findMany({
      where: {
        churchId,
        branchReportId: { in: reportIds },
        package: { status: 'SUBMITTED' },
      },
      select: { branchReportId: true },
    });
    return new Set(rows.map((r) => r.branchReportId!).filter(Boolean));
  }

  private async usedChildPackageIds(churchId: string, packageIds: string[]): Promise<Set<string>> {
    if (!packageIds.length) return new Set();
    const rows = await this.prisma.cellReportPackageItem.findMany({
      where: {
        churchId,
        childPackageId: { in: packageIds },
        package: { status: 'SUBMITTED' },
      },
      select: { childPackageId: true },
    });
    return new Set(rows.map((r) => r.childPackageId!).filter(Boolean));
  }

  private mapPackageRow(
    row: {
      id: string;
      orgUnitId: string;
      levelKey: CellReportPackageLevel;
      periodKind: CellReportPackagePeriod;
      periodStart: Date;
      periodEnd: Date;
      status: CellReportPackageStatus;
      summary: unknown;
      submittedAt: Date | null;
      onBehalf: boolean;
      returnedAt: Date | null;
      returnReason: string | null;
      orgUnit: { name: string };
    },
    items: CellReportPackageDto['items'],
  ): CellReportPackageDto {
    return {
      id: row.id,
      orgUnitId: row.orgUnitId,
      orgUnitName: row.orgUnit.name,
      levelKey: this.levelDto(row.levelKey),
      periodKind: this.periodDto(row.periodKind),
      periodStart: row.periodStart.toISOString(),
      periodEnd: row.periodEnd.toISOString(),
      status: this.statusDto(row.status),
      summary:
        row.summary && typeof row.summary === 'object' && !Array.isArray(row.summary)
          ? (row.summary as Record<string, unknown>)
          : {},
      submittedAt: row.submittedAt?.toISOString() ?? null,
      onBehalf: row.onBehalf,
      returnedAt: row.returnedAt?.toISOString() ?? null,
      returnReason: row.returnReason ?? null,
      items,
    };
  }

  private async assertCanReturn(user: AuthUser, churchId: string, pkg: { status: CellReportPackageStatus; orgUnitId: string; levelKey: CellReportPackageLevel }) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (pkg.status !== 'SUBMITTED') {
      throw new BadRequestException('Only submitted packages can be returned');
    }
    if (ctx.isDeputy || ctx.isOrgAssistant) {
      throw new ForbiddenException('Deputies and org assistants cannot return report packages');
    }
    if (ctx.role === 'admin' || ctx.role === 'pastor') return;
    const unit = await this.orgUnit(churchId, pkg.orgUnitId);
    const scopeRole = hubScopeRole(ctx);
    if (unit.parentId && ctx.leaderOrgUnitId === unit.parentId) {
      if (scopeRole === 'districtLeader' && pkg.levelKey === 'ZONE') return;
      if (scopeRole === 'provincialLeader' && (pkg.levelKey === 'ZONE' || pkg.levelKey === 'DISTRICT')) {
        return;
      }
    }
    throw new ForbiddenException('Not allowed to return this package');
  }

  /** Parent leader for roll-ups; root provincial packages notify unit leader + church overseers. */
  private async digestRecipientEmails(churchId: string, orgUnitId: string): Promise<string[]> {
    const unit = await this.prisma.cellOrgUnit.findFirst({
      where: { id: orgUnitId, churchId },
      select: {
        parentId: true,
        levelKey: true,
        leader: { select: { email: true } },
      },
    });
    if (!unit) return [];
    const emails: string[] = [];
    if (unit.parentId) {
      const parent = await this.prisma.cellOrgUnit.findFirst({
        where: { id: unit.parentId, churchId },
        select: { leader: { select: { email: true } } },
      });
      const parentEmail = parent?.leader?.email?.trim();
      if (parentEmail) emails.push(parentEmail);
    } else {
      const leaderEmail = unit.leader?.email?.trim();
      if (leaderEmail) emails.push(leaderEmail);
    }
    const needsOverseers = !emails.length || unit.levelKey === 'PROVINCE';
    if (needsOverseers) {
      const overseers = await this.prisma.user.findMany({
        where: {
          churchId,
          isActive: true,
          email: { not: '' },
          roles: { some: { role: { name: { in: ['ADMIN', 'PASTOR'] } } } },
        },
        select: { email: true },
        take: 5,
      });
      for (const row of overseers) {
        const email = row.email?.trim();
        if (email && !emails.includes(email)) emails.push(email);
      }
    }
    return emails;
  }

  private async assertCanEmailDigest(
    user: AuthUser,
    churchId: string,
    pkg: { status: CellReportPackageStatus; orgUnitId: string; levelKey: CellReportPackageLevel },
  ) {
    if (pkg.status !== 'SUBMITTED') {
      throw new BadRequestException('Email digest requires a submitted package');
    }
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (ctx.isDeputy || ctx.isOrgAssistant) {
      throw new ForbiddenException('Deputies and org assistants cannot send report digests');
    }
    if (ctx.role === 'admin' || ctx.role === 'pastor') return;
    try {
      await this.assertCanReturn(user, churchId, pkg);
      return;
    } catch (err) {
      if (
        err instanceof ForbiddenException &&
        pkg.levelKey === 'PROVINCE' &&
        ctx.leaderOrgUnitId === pkg.orgUnitId &&
        hubScopeRole(ctx) === 'provincialLeader'
      ) {
        return;
      }
      throw err;
    }
  }

  private async emailPackageDigest(
    churchId: string,
    packageId: string,
    opts?: { respectSubmitSetting?: boolean },
  ) {
    const church = await this.prisma.church.findFirst({
      where: { id: churchId },
      select: { name: true, settings: true },
    });
    if (opts?.respectSubmitSetting !== false) {
      const sla = parseReportPackageSlaFromSettings(church?.settings);
      if (!sla.emailDigestOnSubmit) return { emailed: 0 };
    }

    const row = await this.prisma.cellReportPackage.findFirst({
      where: { id: packageId, churchId },
      include: {
        orgUnit: { select: { name: true, id: true, leaderUserId: true } },
        items: true,
      },
    });
    if (!row) return { emailed: 0 };
    const recipients = await this.digestRecipientEmails(churchId, row.orgUnit.id);
    if (!recipients.length) return { emailed: 0 };

    const periodLabel = `${row.periodKind} ${row.periodStart.toISOString().slice(0, 10)}`;
    const { subject, html } = buildReportPackageDigestHtml({
      churchName: church?.name ?? 'Church',
      orgUnitName: row.orgUnit.name,
      levelKey: row.levelKey,
      periodLabel,
      status: row.status,
      itemCount: row.items.length,
      onBehalf: row.onBehalf,
      summary:
        row.summary && typeof row.summary === 'object' && !Array.isArray(row.summary)
          ? (row.summary as Record<string, unknown>)
          : {},
    });
    const body = `${row.orgUnit.name} report package (${periodLabel}) — ${row.items.length} items`;
    let emailed = 0;
    for (const to of recipients) {
      await this.email.send({
        to,
        subject,
        body,
        html,
        churchId,
      });
      emailed += 1;
    }
    return { emailed };
  }

  async list(user: AuthUser, churchId: string): Promise<CellReportPackageListDto> {
    await this.assertOrgEnabled(churchId);
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (!isMinistryCellsHubLeader(ctx)) {
      return { orgHierarchyEnabled: true, packages: [] };
    }
    const visible = await this.visibleOrgUnitIds(user, churchId);
    const rows = await this.prisma.cellReportPackage.findMany({
      where: { churchId, orgUnitId: { in: [...visible] } },
      include: { orgUnit: { select: { name: true } } },
      orderBy: [{ periodStart: 'desc' }, { levelKey: 'asc' }],
      take: 100,
    });
    return {
      orgHierarchyEnabled: true,
      packages: rows.map((r) =>
        this.mapPackageRow(r, []),
      ),
    };
  }

  async getOne(user: AuthUser, churchId: string, packageId: string): Promise<CellReportPackageDto> {
    await this.assertOrgEnabled(churchId);
    const pkg = await this.assertPackageReadable(user, churchId, packageId);
    const row = await this.prisma.cellReportPackage.findFirst({
      where: { id: pkg.id, churchId },
      include: {
        orgUnit: { select: { name: true } },
        items: {
          include: {
            branchReport: {
              include: {
                branch: { select: { name: true } },
                form: { select: { name: true } },
              },
            },
            childPackage: {
              include: { orgUnit: { select: { name: true } } },
            },
          },
        },
      },
    });
    if (!row) throw new NotFoundException('Report package not found');
    const items = row.items.map((item) => {
      if (item.itemType === 'BRANCH_REPORT' && item.branchReport) {
        return {
          id: item.id,
          itemType: 'branch_report' as const,
          branchReportId: item.branchReportId,
          childPackageId: null,
          label: item.branchReport.form.name,
          branchName: item.branchReport.branch.name,
          submittedAt: item.branchReport.submittedAt.toISOString(),
        };
      }
      return {
        id: item.id,
        itemType: 'child_package' as const,
        branchReportId: null,
        childPackageId: item.childPackageId,
        label: item.childPackage
          ? `${item.childPackage.orgUnit.name} ${this.periodDto(item.childPackage.periodKind)}`
          : 'Child package',
        branchName: null,
        submittedAt: item.childPackage?.submittedAt?.toISOString() ?? null,
      };
    });
    return this.mapPackageRow(row, items);
  }

  private async upsertDraft(
    churchId: string,
    orgUnitId: string,
    levelKey: CellReportPackageLevel,
    periodKind: CellReportPackagePeriod,
    periodStart: Date,
    periodEnd: Date,
    summary: Record<string, unknown>,
    itemRows: { itemType: 'BRANCH_REPORT' | 'CHILD_PACKAGE'; branchReportId?: string; childPackageId?: string }[],
  ) {
    const existing = await this.prisma.cellReportPackage.findFirst({
      where: { churchId, orgUnitId, periodKind, periodStart },
    });
    if (existing?.status === 'SUBMITTED') {
      throw new BadRequestException('Package already submitted for this period');
    }
    const pkg = existing
      ? await (async () => {
          const ok = await this.prisma.cellReportPackage.updateMany({
            where: { id: existing.id, churchId },
            data: {
              summary,
              periodEnd,
              status: 'DRAFT',
              submittedAt: null,
              submittedForUserId: null,
              actorUserId: null,
              onBehalf: false,
              returnedAt: null,
              returnedByUserId: null,
              returnReason: null,
              updatedAt: new Date(),
            },
          });
          if (ok.count !== 1) throw new NotFoundException('Report package not found');
          return this.prisma.cellReportPackage.findFirstOrThrow({
            where: { id: existing.id, churchId },
          });
        })()
      : await this.prisma.cellReportPackage.create({
          data: {
            churchId,
            orgUnitId,
            levelKey,
            periodKind,
            periodStart,
            periodEnd,
            summary,
            status: 'DRAFT',
          },
        });
    await this.prisma.cellReportPackageItem.deleteMany({
      where: { churchId, packageId: pkg.id },
    });
    if (itemRows.length) {
      const branchIds = itemRows.map((r) => r.branchReportId).filter(Boolean) as string[];
      const childIds = itemRows.map((r) => r.childPackageId).filter(Boolean) as string[];
      if (branchIds.length) {
        const count = await this.prisma.cellReport.count({
          where: { churchId, id: { in: branchIds } },
        });
        if (count !== branchIds.length) {
          throw new BadRequestException('One or more branch reports are invalid for this church');
        }
      }
      if (childIds.length) {
        const count = await this.prisma.cellReportPackage.count({
          where: { churchId, id: { in: childIds } },
        });
        if (count !== childIds.length) {
          throw new BadRequestException('One or more child packages are invalid for this church');
        }
      }
      await this.prisma.cellReportPackageItem.createMany({
        data: itemRows.map((row) => ({
          churchId,
          packageId: pkg.id,
          itemType: row.itemType,
          branchReportId: row.branchReportId ?? null,
          childPackageId: row.childPackageId ?? null,
        })),
      });
    }
    return pkg.id;
  }

  private async auditPackageCompose(
    user: AuthUser,
    churchId: string,
    packageId: string,
    orgUnitId: string,
    meta: { levelKey: string; periodKind: string; periodStart: string },
    submit: SubmitCtx,
  ) {
    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: submit.onBehalf
        ? 'CELL_REPORT_PACKAGE_COMPOSED_BY_STAFF'
        : 'CELL_REPORT_PACKAGE_COMPOSED',
      targetType: 'CellReportPackage',
      targetId: packageId,
      metadata: {
        orgUnitId,
        ...meta,
        submittedForUserId: submit.leaderUserId,
      },
    });
  }

  async composeZoneWeekly(user: AuthUser, churchId: string, raw: unknown) {
    const body = ReportPackagePeriodStartSchema.parse(raw);
    await this.assertOrgEnabled(churchId);
    const submit = await this.assertCanSubmit(user, churchId, body.orgUnitId);
    const unit = await this.orgUnit(churchId, body.orgUnitId);
    if (unit.levelKey !== 'ZONE') {
      throw new BadRequestException('Zone weekly packages require a zone org unit');
    }
    const weekStart = startOfWeekUtc(parsePeriodStart(body.periodStart));
    const weekEnd = endOfWeekUtc(weekStart);
    const branches = await this.prisma.cellBranch.findMany({
      where: { churchId, zoneOrgUnitId: body.orgUnitId },
      select: { id: true, name: true },
    });
    const branchIds = branches.map((b) => b.id);
    const reports = await this.prisma.cellReport.findMany({
      where: {
        churchId,
        branchId: { in: branchIds },
        submittedAt: { gte: weekStart, lt: weekEnd },
        form: { kind: { in: CELL_PACKAGE_ROLLUP_FORM_KINDS } },
      },
      include: { branch: { select: { name: true } } },
    });
    const used = await this.usedBranchReportIds(
      churchId,
      reports.map((r) => r.id),
    );
    const included = reports.filter((r) => !used.has(r.id));
    const packageId = await this.upsertDraft(
      churchId,
      body.orgUnitId,
      'ZONE',
      'WEEKLY',
      weekStart,
      weekEnd,
      {
        branchCount: branches.length,
        reportCount: included.length,
        missingBranches: branches
          .filter((b) => !included.some((r) => r.branchId === b.id))
          .map((b) => b.name),
      },
      included.map((r) => ({
        itemType: 'BRANCH_REPORT' as const,
        branchReportId: r.id,
      })),
    );
    await this.auditPackageCompose(user, churchId, packageId, body.orgUnitId, {
      levelKey: 'ZONE',
      periodKind: 'WEEKLY',
      periodStart: weekStart.toISOString(),
    }, submit);
    return this.getOne(user, churchId, packageId);
  }

  async composeDistrictQuarterly(user: AuthUser, churchId: string, raw: unknown) {
    const body = ReportPackagePeriodStartSchema.parse(raw);
    await this.assertOrgEnabled(churchId);
    const submit = await this.assertCanSubmit(user, churchId, body.orgUnitId);
    const unit = await this.orgUnit(churchId, body.orgUnitId);
    if (unit.levelKey !== 'DISTRICT') {
      throw new BadRequestException('District packages require a district org unit');
    }
    const quarterStart = startOfQuarterUtc(parsePeriodStart(body.periodStart));
    const quarterEnd = endOfQuarterUtc(quarterStart);
    const zones = await this.prisma.cellOrgUnit.findMany({
      where: { churchId, parentId: body.orgUnitId, levelKey: 'ZONE' },
      select: { id: true, name: true },
    });
    const zoneIds = zones.map((z) => z.id);
    const childPackages = await this.prisma.cellReportPackage.findMany({
      where: {
        churchId,
        orgUnitId: { in: zoneIds },
        levelKey: 'ZONE',
        periodKind: 'WEEKLY',
        status: 'SUBMITTED',
        periodStart: { gte: quarterStart, lt: quarterEnd },
      },
    });
    const used = await this.usedChildPackageIds(
      churchId,
      childPackages.map((p) => p.id),
    );
    const included = childPackages.filter((p) => !used.has(p.id));
    const packageId = await this.upsertDraft(
      churchId,
      body.orgUnitId,
      'DISTRICT',
      'QUARTERLY',
      quarterStart,
      quarterEnd,
      {
        zoneCount: zones.length,
        weeklyPackageCount: included.length,
        missingZones: zones
          .filter((z) => !included.some((p) => p.orgUnitId === z.id))
          .map((z) => z.name),
      },
      included.map((p) => ({
        itemType: 'CHILD_PACKAGE' as const,
        childPackageId: p.id,
      })),
    );
    await this.auditPackageCompose(user, churchId, packageId, body.orgUnitId, {
      levelKey: 'DISTRICT',
      periodKind: 'QUARTERLY',
      periodStart: quarterStart.toISOString(),
    }, submit);
    return this.getOne(user, churchId, packageId);
  }

  async composeProvinceQuarterly(user: AuthUser, churchId: string, raw: unknown) {
    const body = ReportPackagePeriodStartSchema.parse(raw);
    await this.assertOrgEnabled(churchId);
    const submit = await this.assertCanSubmit(user, churchId, body.orgUnitId);
    const unit = await this.orgUnit(churchId, body.orgUnitId);
    if (unit.levelKey !== 'PROVINCE') {
      throw new BadRequestException('Provincial packages require a province org unit');
    }
    const quarterStart = startOfQuarterUtc(parsePeriodStart(body.periodStart));
    const quarterEnd = endOfQuarterUtc(quarterStart);
    const districts = await this.prisma.cellOrgUnit.findMany({
      where: { churchId, parentId: body.orgUnitId, levelKey: 'DISTRICT' },
      select: { id: true, name: true },
    });
    const directZones = await this.prisma.cellOrgUnit.findMany({
      where: { churchId, parentId: body.orgUnitId, levelKey: 'ZONE' },
      select: { id: true },
    });
    const districtIds = districts.map((d) => d.id);
    const districtPackages = await this.prisma.cellReportPackage.findMany({
      where: {
        churchId,
        orgUnitId: { in: districtIds },
        levelKey: 'DISTRICT',
        periodKind: 'QUARTERLY',
        status: 'SUBMITTED',
        periodStart: quarterStart,
      },
    });
    const zoneWeeklyFallback: { id: string; orgUnitId: string }[] = [];
    if (directZones.length && !districtIds.length) {
      const zIds = directZones.map((z) => z.id);
      const weekly = await this.prisma.cellReportPackage.findMany({
        where: {
          churchId,
          orgUnitId: { in: zIds },
          levelKey: 'ZONE',
          periodKind: 'WEEKLY',
          status: 'SUBMITTED',
          periodStart: { gte: quarterStart, lt: quarterEnd },
        },
        select: { id: true, orgUnitId: true },
      });
      zoneWeeklyFallback.push(...weekly);
    }
    const used = await this.usedChildPackageIds(churchId, [
      ...districtPackages.map((p) => p.id),
      ...zoneWeeklyFallback.map((p) => p.id),
    ]);
    const includedDistrict = districtPackages.filter((p) => !used.has(p.id));
    const includedZone = zoneWeeklyFallback.filter((p) => !used.has(p.id));
    const items = [
      ...includedDistrict.map((p) => ({
        itemType: 'CHILD_PACKAGE' as const,
        childPackageId: p.id,
      })),
      ...includedZone.map((p) => ({
        itemType: 'CHILD_PACKAGE' as const,
        childPackageId: p.id,
      })),
    ];
    const packageId = await this.upsertDraft(
      churchId,
      body.orgUnitId,
      'PROVINCE',
      'QUARTERLY',
      quarterStart,
      quarterEnd,
      {
        districtCount: districts.length,
        districtPackageCount: includedDistrict.length,
        directZoneWeeklyCount: includedZone.length,
      },
      items,
    );
    await this.auditPackageCompose(user, churchId, packageId, body.orgUnitId, {
      levelKey: 'PROVINCE',
      periodKind: 'QUARTERLY',
      periodStart: quarterStart.toISOString(),
    }, submit);
    return this.getOne(user, churchId, packageId);
  }

  async submit(user: AuthUser, churchId: string, packageId: string) {
    await this.assertOrgEnabled(churchId);
    const pkg = await this.assertPackageReadable(user, churchId, packageId);
    const submit = await this.assertCanSubmit(user, churchId, pkg.orgUnitId);
    if (pkg.status === 'SUBMITTED') {
      throw new BadRequestException('Package already submitted');
    }
    if (pkg.status !== 'DRAFT' && pkg.status !== 'RETURNED') {
      throw new BadRequestException('Package cannot be submitted in its current state');
    }
    const count = await this.prisma.cellReportPackageItem.count({
      where: { churchId, packageId: pkg.id },
    });
    if (count === 0) {
      throw new BadRequestException('Cannot submit an empty package — compose it first');
    }
    const now = new Date();
    await this.prisma.cellReportPackage.updateMany({
      where: { id: pkg.id, churchId, status: { in: ['DRAFT', 'RETURNED'] } },
      data: {
        status: 'SUBMITTED',
        submittedAt: now,
        submittedForUserId: submit.leaderUserId,
        actorUserId: user.userId,
        onBehalf: submit.onBehalf,
        returnedAt: null,
        returnedByUserId: null,
        returnReason: null,
      },
    });
    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: submit.onBehalf
        ? 'CELL_REPORT_PACKAGE_SUBMITTED_ON_BEHALF'
        : 'CELL_REPORT_PACKAGE_SUBMITTED',
      targetType: 'CellReportPackage',
      targetId: pkg.id,
      metadata: {
        orgUnitId: pkg.orgUnitId,
        levelKey: pkg.levelKey,
        periodKind: pkg.periodKind,
        periodStart: pkg.periodStart.toISOString(),
        submittedForUserId: submit.leaderUserId,
      },
    });
    const emailed = await this.emailPackageDigest(churchId, packageId, { respectSubmitSetting: true });
    if (emailed.emailed > 0) {
      await this.securityAudit.append({
        churchId,
        actorId: user.userId,
        action: 'CELL_REPORT_PACKAGE_DIGEST_EMAILED',
        targetType: 'CellReportPackage',
        targetId: pkg.id,
      });
    }
    return this.getOne(user, churchId, packageId);
  }

  async returnPackage(user: AuthUser, churchId: string, packageId: string, raw: unknown) {
    const { reason } = ReturnCellReportPackageSchema.parse(raw);
    await this.assertOrgEnabled(churchId);
    const pkg = await this.assertPackageReadable(user, churchId, packageId);
    await this.assertCanReturn(user, churchId, pkg);
    await this.prisma.cellReportPackage.updateMany({
      where: { id: pkg.id, churchId, status: 'SUBMITTED' },
      data: {
        status: 'RETURNED',
        submittedAt: null,
        submittedForUserId: null,
        actorUserId: null,
        onBehalf: false,
        returnedAt: new Date(),
        returnedByUserId: user.userId,
        returnReason: reason.trim(),
      },
    });
    const unit = await this.orgUnit(churchId, pkg.orgUnitId);
    if (unit.leaderUserId) {
      await this.prisma.notification.create({
        data: {
          churchId,
          userId: unit.leaderUserId,
          title: 'Report package returned for revision',
          body: reason.trim().slice(0, 2000),
          type: 'GENERAL',
          data: { kind: 'CELL_REPORT_PACKAGE_RETURNED', packageId: pkg.id, orgUnitId: pkg.orgUnitId },
        },
      });
    }
    await this.securityAudit.append({
      churchId,
      actorId: user.userId,
      action: 'CELL_REPORT_PACKAGE_RETURNED',
      targetType: 'CellReportPackage',
      targetId: pkg.id,
      metadata: { orgUnitId: pkg.orgUnitId, reason: reason.trim().slice(0, 500) },
    });
    return this.getOne(user, churchId, packageId);
  }

  async sendEmailDigest(user: AuthUser, churchId: string, packageId: string) {
    await this.assertOrgEnabled(churchId);
    const pkg = await this.assertPackageReadable(user, churchId, packageId);
    await this.assertCanEmailDigest(user, churchId, pkg);
    const result = await this.emailPackageDigest(churchId, packageId, {
      respectSubmitSetting: false,
    });
    if (result.emailed > 0) {
      await this.securityAudit.append({
        churchId,
        actorId: user.userId,
        action: 'CELL_REPORT_PACKAGE_DIGEST_EMAILED',
        targetType: 'CellReportPackage',
        targetId: packageId,
      });
    }
    return result;
  }
}