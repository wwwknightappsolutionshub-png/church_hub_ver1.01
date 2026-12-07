import { ForbiddenException, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { validate as isUuid } from 'uuid';
import { PrismaService } from '../../prisma/prisma.module';
import { ModuleAccessService, type UserMemberContext } from '../access/module-access.service';
import { FollowUpService } from '../follow-up/follow-up.service';
import { PipelineResolveService } from '../follow-up/pipeline-resolve.service';
import {
  buildMonthlyReportCounts,
  buildSundayRollCall,
  buildUnitGrowth,
  londonDateKey,
} from './workforce-oversight.util';
import {
  buildAttendanceTrend,
  buildWorkforceInsights,
  isWorkforceOversightUnitName,
} from './workforce-insights.util';
import { WorkforceReportingAssignmentsService } from '../access/workforce-reporting-assignments.service';

@Injectable()
export class WorkforceOversightService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleAccess: ModuleAccessService,
    private readonly followUp: FollowUpService,
    private readonly pipeline: PipelineResolveService,
    private readonly reportingAssignments: WorkforceReportingAssignmentsService,
  ) {}

  async assertLeader(
    userId: string,
    churchId: string,
  ): Promise<UserMemberContext & { memberId: string }> {
    const ctx = await this.moduleAccess.resolveContext(userId, churchId);
    if (!ctx) throw new ForbiddenException('Workforce oversight is limited to Elders Team leaders');
    const oversight = await this.moduleAccess.resolveOversightUnitIds(ctx);
    if (oversight.workforceLeaderUnitIds.length === 0) {
      throw new ForbiddenException('Workforce oversight is limited to Elders Team leaders');
    }
    const memberId = ctx.memberId;
    if (!memberId) {
      throw new BadRequestException('Workforce oversight requires a linked member profile');
    }
    return { ...ctx, memberId };
  }

  private async membersForOverview(
    churchId: string,
    memberId: string | undefined,
    unitIds: string[] | undefined,
  ): Promise<Array<{ createdAt: Date; gender: string; dateOfBirth: Date | null }>> {
    if (!memberId) {
      return this.prisma.member.findMany({
        where: { churchId, deletedAt: null },
        select: { createdAt: true, gender: true, dateOfBirth: true },
      });
    }
    if (!unitIds?.length) return [];
    const links = await this.prisma.serviceUnitMember.findMany({
      where: {
        serviceUnitId: { in: unitIds },
        serviceUnit: { churchId, isActive: true },
        member: { churchId, deletedAt: null },
      },
      select: {
        memberId: true,
        member: { select: { createdAt: true, gender: true, dateOfBirth: true } },
      },
    });
    const seen = new Set<string>();
    const members: Array<{ createdAt: Date; gender: string; dateOfBirth: Date | null }> = [];
    for (const link of links) {
      if (seen.has(link.memberId)) continue;
      seen.add(link.memberId);
      members.push(link.member);
    }
    return members;
  }

  /** Departmental units visible in workforce reports (excludes the Workforce oversight unit). */
  private async reportingUnits(churchId: string) {
    const units = await this.prisma.serviceUnit.findMany({
      where: { churchId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    return units.filter((unit) => !isWorkforceOversightUnitName(unit.name));
  }

  async resolveReportingScope(
    churchId: string,
    opts: { memberId?: string; churchStaff?: boolean; unitId?: string },
  ): Promise<{ units: Array<{ id: string; name: string }>; unitIds: string[] }> {
    let units: Array<{ id: string; name: string }>;
    if (opts.churchStaff) units = await this.reportingUnits(churchId);
    else if (opts.memberId) units = await this.reportingAssignments.assignedUnitsForMember(churchId, opts.memberId);
    else units = [];
    const allowed = new Set(units.map((unit) => unit.id));
    if (opts.unitId) {
      if (!isUuid(opts.unitId)) throw new BadRequestException('Invalid service unit id');
      if (!allowed.has(opts.unitId)) throw new NotFoundException('Service unit not found in your oversight scope');
      return { units: units.filter((unit) => unit.id === opts.unitId), unitIds: [opts.unitId] };
    }
    return { units, unitIds: units.map((unit) => unit.id) };
  }

  reportingScopeForLeader(churchId: string, memberId: string) {
    return this.resolveReportingScope(churchId, { memberId });
  }

  async attendance(churchId: string, from: Date, to: Date, unitIds?: string[] | null) {
    const all = await this.reportingUnits(churchId);
    const units =
      unitIds === undefined || unitIds === null
        ? all
        : all.filter((unit) => unitIds.includes(unit.id));
    if (units.length === 0) {
      return buildSundayRollCall({ units: [], from, to, records: [] });
    }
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

  async meetingReports(churchId: string, from: Date, to: Date, unitIds?: string[] | null) {
    const scopeIds =
      unitIds === undefined || unitIds === null
        ? (await this.reportingUnits(churchId)).map((unit) => unit.id)
        : unitIds;
    if (scopeIds.length === 0) return [];
    const reports = await this.prisma.serviceUnitWeeklyReport.findMany({
      where: {
        churchId,
        serviceUnitId: { in: scopeIds },
        createdAt: { gte: from, lt: to },
      },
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

  async analytics(churchId: string, from: Date, to: Date, unitIds?: string[] | null) {
    const all = await this.reportingUnits(churchId);
    const scope =
      unitIds === undefined || unitIds === null ? all : all.filter((unit) => unitIds.includes(unit.id));
    const scopeIdSet = scope.map((unit) => unit.id);
    const scopedUnitIds = unitIds === undefined || unitIds === null ? undefined : unitIds;
    const churchWidePipeline = scopedUnitIds === undefined || scopedUnitIds === null;
    const [attendance, reports, memberships, stageRows, firstTimerRows, resolved] = await Promise.all([
      this.attendance(churchId, from, to, scopedUnitIds),
      scopeIdSet.length === 0
        ? Promise.resolve([])
        : this.prisma.serviceUnitWeeklyReport.findMany({
            where: {
              churchId,
              serviceUnitId: { in: scopeIdSet },
              createdAt: { gte: from, lt: to },
            },
            select: { serviceUnitId: true, createdAt: true, serviceUnit: { select: { name: true } } },
          }),
      scopeIdSet.length === 0
        ? Promise.resolve([])
        : this.prisma.serviceUnitMember.findMany({
            where: { serviceUnitId: { in: scopeIdSet }, serviceUnit: { churchId, isActive: true } },
            select: { serviceUnitId: true, joinedAt: true },
          }),
      churchWidePipeline
        ? this.prisma.followUp.groupBy({
            by: ['stage'],
            where: { churchId, updatedAt: { gte: from, lt: to } },
            _count: { id: true },
          })
        : Promise.resolve([]),
      scopeIdSet.length === 0
        ? Promise.resolve([])
        : this.prisma.serviceUnitAttendance.findMany({
            where: {
              churchId,
              meetingDate: { gte: from, lt: to },
              ...(churchWidePipeline ? {} : { serviceUnitId: { in: scopeIdSet } }),
            },
            select: { firstTimersCount: true },
          }),
      churchWidePipeline ? this.pipeline.resolveForChurch(churchId).catch(() => null) : Promise.resolve(null),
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
      unitGrowth: buildUnitGrowth({ units: scope, joinedAt: memberships, from, to }),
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
      units: scope.map((unit) => ({ id: unit.id, name: unit.name })),
      attendanceTrend: buildAttendanceTrend(attendance),
      insights: buildWorkforceInsights({
        attendance,
        monthlyReports: buildMonthlyReportCounts(
          reports.map((report) => ({
            serviceUnitId: report.serviceUnitId,
            unitName: report.serviceUnit.name,
            createdAt: report.createdAt,
          })),
        ),
        units: scope,
      }),
    };
  }

  async attendanceInsights(churchId: string, from: Date, to: Date, unitIds?: string[] | null) {
    const all = await this.reportingUnits(churchId);
    const units =
      unitIds === undefined || unitIds === null ? all : all.filter((unit) => unitIds.includes(unit.id));
    if (units.length === 0) {
      return buildWorkforceInsights({ attendance: [], monthlyReports: [], units: [] });
    }
    const scopedIds = unitIds === undefined || unitIds === null ? undefined : unitIds;
    const [attendance, reports] = await Promise.all([
      this.attendance(churchId, from, to, scopedIds),
      this.prisma.serviceUnitWeeklyReport.findMany({
        where: { churchId, serviceUnitId: { in: units.map((unit) => unit.id) }, createdAt: { gte: from, lt: to } },
        select: { serviceUnitId: true, createdAt: true, serviceUnit: { select: { name: true } } },
      }),
    ]);
    return buildWorkforceInsights({
      attendance,
      monthlyReports: buildMonthlyReportCounts(
        reports.map((report) => ({
          serviceUnitId: report.serviceUnitId,
          unitName: report.serviceUnit.name,
          createdAt: report.createdAt,
        })),
      ),
      units,
    });
  }

  messageTemplates(churchId: string) {
    return this.followUp.listTemplates(churchId);
  }

  async overview(churchId: string, memberId?: string) {
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const scope = memberId ? await this.resolveReportingScope(churchId, { memberId }) : null;
    const unitIds = scope?.unitIds;
    const [members, meetings, attendance] = await Promise.all([
      this.membersForOverview(churchId, memberId, unitIds),
      this.prisma.serviceUnitMeeting.findMany({
        where: {
          churchId,
          startsAt: { gte: now },
          ...(memberId
            ? unitIds && unitIds.length > 0
              ? { serviceUnitId: { in: unitIds } }
              : { serviceUnitId: { in: [] as string[] } }
            : {}),
        },
        orderBy: { startsAt: 'asc' },
        take: 8,
        select: { title: true, startsAt: true, serviceUnit: { select: { name: true } } },
      }),
      this.attendance(churchId, from, now, memberId ? scope!.unitIds : undefined),
    ]);
    const present = attendance.reduce((sum, row) => sum + row.present, 0);
    return {
      ...buildPeopleOverview(members, now),
      events: meetings.map((row) => ({
        title: row.title,
        when: row.startsAt.toISOString(),
        place: row.serviceUnit.name,
      })),
      kpis: [{ label: 'Sunday attendance', value: String(present) }],
    };
  }
}

function buildPeopleOverview(
  members: Array<{ createdAt: Date; gender: string; dateOfBirth: Date | null }>,
  now: Date,
) {
  const buckets = new Map<string, number>();
  for (let i = 0; i < 6; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    buckets.set(`${d.getFullYear()}-${d.getMonth()}`, 0);
  }
  let before = 0;
  for (const member of members) {
    const key = `${member.createdAt.getFullYear()}-${member.createdAt.getMonth()}`;
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1);
    else if (member.createdAt < new Date(now.getFullYear(), now.getMonth() - 5, 1)) before += 1;
  }
  let running = before;
  const growth = [...buckets.entries()].map(([key, added]) => {
    running += added;
    const [year, month] = key.split('-').map(Number);
    return { label: new Date(year, month, 1).toLocaleString('en', { month: 'short' }), value: running };
  });
  const genderCounts = { Female: 0, Male: 0, Unknown: 0 };
  const ageCounts = new Map<string, number>([
    ['Children: 0–12', 0],
    ['Teens: 13–17', 0],
    ['Young adults: 18–39', 0],
    ['Adults: 40+', 0],
    ['Unknown', 0],
  ]);
  for (const member of members) {
    if (member.gender === 'FEMALE') genderCounts.Female += 1;
    else if (member.gender === 'MALE') genderCounts.Male += 1;
    else genderCounts.Unknown += 1;
    const band = ageBand(member.dateOfBirth, now);
    ageCounts.set(band, (ageCounts.get(band) ?? 0) + 1);
  }
  const total = members.length || 1;
  const slices = (counts: Record<string, number> | Map<string, number>) =>
    [...(counts instanceof Map ? counts.entries() : Object.entries(counts))]
      .filter(([, count]) => count > 0)
      .map(([label, count]) => ({ label, pct: Math.round((count / total) * 100) }));
  return { totalMembers: members.length, growth, gender: slices(genderCounts), age: slices(ageCounts) };
}

function ageBand(dob: Date | null, now: Date) {
  if (!dob) return 'Unknown';
  let age = now.getFullYear() - dob.getFullYear();
  const month = now.getMonth() - dob.getMonth();
  if (month < 0 || (month === 0 && now.getDate() < dob.getDate())) age -= 1;
  if (age < 0) return 'Unknown';
  if (age <= 12) return 'Children: 0–12';
  if (age <= 17) return 'Teens: 13–17';
  if (age <= 39) return 'Young adults: 18–39';
  return 'Adults: 40+';
}
