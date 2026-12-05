import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.module';
import { ModuleAccessService } from '../access/module-access.service';
import { FollowUpService } from '../follow-up/follow-up.service';
import { PipelineResolveService } from '../follow-up/pipeline-resolve.service';
import {
  buildMonthlyReportCounts,
  buildSundayRollCall,
  buildUnitGrowth,
  londonDateKey,
} from './workforce-oversight.util';

@Injectable()
export class WorkforceOversightService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleAccess: ModuleAccessService,
    private readonly followUp: FollowUpService,
    private readonly pipeline: PipelineResolveService,
  ) {}

  async assertLeader(userId: string, churchId: string) {
    const ctx = await this.moduleAccess.resolveContext(userId, churchId);
    if (!ctx) throw new ForbiddenException('Workforce oversight is limited to Elders Team leaders');
    const oversight = await this.moduleAccess.resolveOversightUnitIds(ctx);
    if (oversight.workforceLeaderUnitIds.length === 0) {
      throw new ForbiddenException('Workforce oversight is limited to Elders Team leaders');
    }
  }

  private async units(churchId: string) {
    return this.prisma.serviceUnit.findMany({
      where: { churchId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  async attendance(churchId: string, from: Date, to: Date) {
    const units = await this.units(churchId);
    const records = await this.prisma.attendanceRecord.findMany({
      where: {
        churchId,
        scope: 'DEPARTMENT',
        serviceUnitId: { in: units.map((unit) => unit.id) },
        serviceDate: { gte: from, lt: to },
      },
      select: { serviceUnitId: true, serviceDate: true, present: true },
    });
    return buildSundayRollCall({
      units,
      from,
      to,
      records: records.flatMap((record) =>
        record.serviceUnitId
          ? [{ serviceUnitId: record.serviceUnitId, serviceDate: record.serviceDate, present: record.present }]
          : [],
      ),
    });
  }

  async meetingReports(churchId: string, from: Date, to: Date) {
    const reports = await this.prisma.serviceUnitWeeklyReport.findMany({
      where: { churchId, createdAt: { gte: from, lt: to } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        weekStart: true,
        body: true,
        emailedAt: true,
        createdAt: true,
        serviceUnit: { select: { id: true, name: true } },
      },
    });
    return reports.map((report) => ({
      id: report.id,
      serviceUnitId: report.serviceUnit.id,
      unitName: report.serviceUnit.name,
      weekStart: londonDateKey(report.weekStart),
      body: report.body,
      emailedAt: report.emailedAt?.toISOString() ?? null,
      createdAt: report.createdAt.toISOString(),
    }));
  }

  async analytics(churchId: string, from: Date, to: Date) {
    const [attendance, reports, units, memberships, stageRows, firstTimerRows, resolved] = await Promise.all([
      this.attendance(churchId, from, to),
      this.prisma.serviceUnitWeeklyReport.findMany({
        where: { churchId, createdAt: { gte: from, lt: to } },
        select: { serviceUnitId: true, createdAt: true, serviceUnit: { select: { name: true } } },
      }),
      this.units(churchId),
      this.prisma.serviceUnitMember.findMany({
        where: { serviceUnit: { churchId, isActive: true } },
        select: { serviceUnitId: true, joinedAt: true },
      }),
      this.prisma.followUp.groupBy({
        by: ['stage'],
        where: { churchId, updatedAt: { gte: from, lt: to } },
        _count: { id: true },
      }),
      this.prisma.serviceUnitAttendance.findMany({
        where: { churchId, meetingDate: { gte: from, lt: to } },
        select: { firstTimersCount: true },
      }),
      this.pipeline.resolveForChurch(churchId).catch(() => null),
    ]);
    const labels = new Map((resolved?.stages ?? []).map((stage) => [stage.key, stage.label]));
    const sundayByUnit = new Map<string, { serviceUnitId: string; unitName: string; present: number; absent: number }>();
    for (const row of attendance) {
      const current = sundayByUnit.get(row.serviceUnitId) ?? {
        serviceUnitId: row.serviceUnitId,
        unitName: row.unitName,
        present: 0,
        absent: 0,
      };
      current.present += row.present;
      current.absent += row.absent;
      sundayByUnit.set(row.serviceUnitId, current);
    }
    return {
      sundayAttendance: [...sundayByUnit.values()].sort((a, b) => a.unitName.localeCompare(b.unitName)),
      monthlyReports: buildMonthlyReportCounts(
        reports.map((report) => ({
          serviceUnitId: report.serviceUnitId,
          unitName: report.serviceUnit.name,
          createdAt: report.createdAt,
        })),
      ),
      unitGrowth: buildUnitGrowth({ units, joinedAt: memberships, from, to }),
      churchGrowth: {
        firstTimers: firstTimerRows.reduce((sum, row) => sum + row.firstTimersCount, 0),
        stages: stageRows
          .map((row) => ({
            stage: row.stage,
            label: labels.get(row.stage) ?? row.stage,
            count: row._count.id,
          }))
          .sort((a, b) => a.label.localeCompare(b.label)),
      },
    };
  }

  messageTemplates(churchId: string) {
    return this.followUp.listTemplates(churchId);
  }
}
