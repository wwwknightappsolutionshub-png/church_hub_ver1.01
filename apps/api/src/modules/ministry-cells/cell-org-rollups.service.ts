import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  OrgRollupsQuerySchema,
  levelKeyFromPrisma,
  type MinistryCellsOrgRollupsDto,
  type OrgRollupBranchRow,
  type OrgRollupUnitRow,
} from '@church-hub/shared-types';
import type { CellOrgLevelKey as PrismaOrgLevel } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.module';
import type { AuthUser } from '../auth/current-user.decorator';
import {
  MinistryCellsAccessService,
  type MinistryCellsResolved,
} from './ministry-cells-access.service';
import { cellBranchWhereForContext, isMinistryCellsHubLeader } from './cell-hub-scope.util';
import {
  filterOrgUnitsForViewer,
  provinceIdByOrgUnitId,
} from './cell-org-viewer.util';

type OrgUnitRow = {
  id: string;
  name: string;
  levelKey: PrismaOrgLevel;
  parentId: string | null;
  cellProvinceId: string | null;
};

@Injectable()
export class CellOrgRollupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MinistryCellsAccessService,
  ) {}

  private zoneIdsUnderUnit(unitId: string, units: OrgUnitRow[]): string[] {
    const byParent = new Map<string, OrgUnitRow[]>();
    for (const u of units) {
      if (!u.parentId) continue;
      const list = byParent.get(u.parentId) ?? [];
      list.push(u);
      byParent.set(u.parentId, list);
    }
    const unit = units.find((u) => u.id === unitId);
    if (!unit) return [];
    if (unit.levelKey === 'ZONE') return [unitId];
    const kids = byParent.get(unitId) ?? [];
    return kids.flatMap((k) => this.zoneIdsUnderUnit(k.id, units));
  }

  private aggregateBranches(
    branchIds: string[],
    branches: { id: string; name: string; _count: { members: number } }[],
    metrics: Map<
      string,
      { avgAttendance: number; reportCompliance: number }
    >,
  ): { rows: OrgRollupBranchRow[]; totals: Omit<OrgRollupUnitRow, 'orgUnitId' | 'levelKey' | 'name' | 'branches'> } {
    const idSet = new Set(branchIds);
    const scoped = branches.filter((b) => idSet.has(b.id));
    const rows: OrgRollupBranchRow[] = scoped.map((b) => {
      const m = metrics.get(b.id);
      return {
        branchId: b.id,
        name: b.name,
        memberCount: b._count.members,
        avgAttendance: m?.avgAttendance ?? 0,
        reportCompliance: m?.reportCompliance ?? 0,
      };
    });
    const branchCount = rows.length;
    const memberCount = rows.reduce((s, r) => s + r.memberCount, 0);
    const avgAttendance =
      branchCount > 0
        ? Math.round((rows.reduce((s, r) => s + r.avgAttendance, 0) / branchCount) * 10) / 10
        : 0;
    const reportCompliance =
      branchCount > 0
        ? Math.round(rows.reduce((s, r) => s + r.reportCompliance, 0) / branchCount)
        : 0;
    return {
      rows,
      totals: { branchCount, memberCount, avgAttendance, reportCompliance },
    };
  }

  async getRollups(user: AuthUser, churchId: string, raw: unknown): Promise<MinistryCellsOrgRollupsDto> {
    const query = OrgRollupsQuerySchema.parse(raw ?? {});
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (!isMinistryCellsHubLeader(ctx)) {
      throw new ForbiddenException('Org rollups require hub leader access');
    }

    const from = query.from ? new Date(query.from) : new Date(Date.now() - 90 * 86400000);
    const to = query.to ? new Date(query.to) : new Date();
    const fromIso = from.toISOString();
    const toIso = to.toISOString();

    if (!ctx.orgHierarchyEnabled) {
      return { orgHierarchyEnabled: false, from: fromIso, to: toIso, units: [] };
    }

    const orgUnits = await this.prisma.cellOrgUnit.findMany({
      where: { churchId },
      select: {
        id: true,
        name: true,
        levelKey: true,
        parentId: true,
        cellProvinceId: true,
      },
    });
    const provByUnit = provinceIdByOrgUnitId(orgUnits);
    const visibleAll = filterOrgUnitsForViewer(ctx, orgUnits, provByUnit);
    const visible = visibleAll.filter((u) =>
      ['PROVINCE', 'DISTRICT', 'ZONE'].includes(u.levelKey),
    );

    const branchWhere = cellBranchWhereForContext(churchId, ctx);
    const branches = await this.prisma.cellBranch.findMany({
      where: branchWhere,
      select: {
        id: true,
        name: true,
        zoneOrgUnitId: true,
        _count: { select: { members: true } },
      },
    });
    const branchIds = branches.map((b) => b.id);
    const weeksInRange = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / (7 * 86400000)));

    const [attendance, reports] = await Promise.all([
      this.prisma.cellAttendance.findMany({
        where: { churchId, branchId: { in: branchIds }, weekStart: { gte: from, lte: to } },
        select: { branchId: true, presentCount: true },
      }),
      this.prisma.cellReport.findMany({
        where: { churchId, branchId: { in: branchIds }, submittedAt: { gte: from, lte: to } },
        select: { branchId: true },
      }),
    ]);

    const metrics = new Map<string, { avgAttendance: number; reportCompliance: number }>();
    for (const b of branches) {
      const bAttendance = attendance.filter((a) => a.branchId === b.id);
      const bReports = reports.filter((r) => r.branchId === b.id);
      const avgAttendance =
        bAttendance.length > 0
          ? Math.round(
              (bAttendance.reduce((s, a) => s + a.presentCount, 0) / bAttendance.length) * 10,
            ) / 10
          : 0;
      const reportCompliance = Math.min(100, Math.round((bReports.length / weeksInRange) * 100));
      metrics.set(b.id, { avgAttendance, reportCompliance });
    }

    const branchesByZone = new Map<string, string[]>();
    for (const b of branches) {
      if (!b.zoneOrgUnitId) continue;
      const list = branchesByZone.get(b.zoneOrgUnitId) ?? [];
      list.push(b.id);
      branchesByZone.set(b.zoneOrgUnitId, list);
    }

    const units: OrgRollupUnitRow[] = [];
    for (const unit of visible) {
      const zoneIds = this.zoneIdsUnderUnit(unit.id, orgUnits);
      const branchIdsForUnit = Array.from(
        new Set(zoneIds.flatMap((zid) => branchesByZone.get(zid) ?? [])),
      );
      const { rows, totals } = this.aggregateBranches(branchIdsForUnit, branches, metrics);
      units.push({
        orgUnitId: unit.id,
        levelKey: levelKeyFromPrisma(unit.levelKey),
        name: unit.name,
        branches: rows,
        ...totals,
      });
    }

    return { orgHierarchyEnabled: true, from: fromIso, to: toIso, units };
  }
}