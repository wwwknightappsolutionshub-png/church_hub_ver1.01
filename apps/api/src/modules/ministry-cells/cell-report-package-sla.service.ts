import { Injectable } from '@nestjs/common';
import { parseMinistryCellsOrgFromSettings, parseReportPackageSlaFromSettings } from '@church-hub/shared-types';
import { RedisCacheService } from '../../common/cache/redis-cache.service';
import { PrismaService } from '../../prisma/prisma.module';
import { EmailAdapter } from '../notifications/adapters/email.adapter';
import { endOfWeekUtc, startOfWeekUtc } from './cell-report-period.util';

const SLA_DEDUPE_TTL_SEC = 8 * 24 * 60 * 60;

@Injectable()
export class CellReportPackageSlaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailAdapter,
    private readonly cache: RedisCacheService,
  ) {}

  async runDueReminders() {
    let sent = 0;
    let cursor: string | undefined;
    for (;;) {
      const churchRows = await this.prisma.cellOrgUnit.findMany({
        where: {
          levelKey: 'ZONE',
          ...(cursor ? { churchId: { gt: cursor } } : {}),
        },
        distinct: ['churchId'],
        select: { churchId: true },
        orderBy: { churchId: 'asc' },
        take: 50,
      });
      if (!churchRows.length) break;
      for (const { churchId } of churchRows) {
        const church = await this.prisma.church.findFirst({
          where: { id: churchId },
          select: { id: true, name: true, settings: true },
        });
        if (!church) continue;
        const org = parseMinistryCellsOrgFromSettings(church.settings);
        if (!org.enabled) continue;
        sent += await this.remindChurch(church.id, church.name, church.settings);
      }
      cursor = churchRows[churchRows.length - 1]!.churchId;
    }
    return { reminders: sent };
  }

  private slaDedupeKey(kind: 'package' | 'branch', churchId: string, entityId: string, week: string) {
    return `cell-report-sla:${kind}:${churchId}:${entityId}:${week}`;
  }

  private async remindChurch(churchId: string, churchName: string, settings: unknown) {
    const sla = parseReportPackageSlaFromSettings(settings);
    const now = Date.now();
    const priorWeekStart = startOfWeekUtc(new Date(now - 8 * 86400000));
    const priorWeekEnd = endOfWeekUtc(priorWeekStart);
    const weekLabel = priorWeekStart.toISOString().slice(0, 10);
    const packageDueAt =
      priorWeekEnd.getTime() + sla.weeklyPackageDueDaysAfterWeekEnd * 86400000;
    const branchDueAt =
      priorWeekEnd.getTime() + sla.branchWeeklyReportDueDaysAfterWeekEnd * 86400000;
    if (now < packageDueAt && now < branchDueAt) return 0;

    const zones = await this.prisma.cellOrgUnit.findMany({
      where: { churchId, levelKey: 'ZONE' },
      select: { id: true, name: true, leaderUserId: true, leader: { select: { email: true, id: true } } },
    });
    let count = 0;
    for (const zone of zones) {
      if (now >= packageDueAt) {
        const pkg = await this.prisma.cellReportPackage.findFirst({
          where: {
            churchId,
            orgUnitId: zone.id,
            periodKind: 'WEEKLY',
            periodStart: priorWeekStart,
            status: 'SUBMITTED',
          },
        });
        if (!pkg && zone.leaderUserId) {
          const dedupeKey = this.slaDedupeKey('package', churchId, zone.id, weekLabel);
          const first = await this.cache.setIfAbsent(dedupeKey, SLA_DEDUPE_TTL_SEC);
          if (!first) continue;
            await this.notify(
              churchId,
              zone.leaderUserId,
              'Zone weekly report package overdue',
              `Submit the weekly report package for ${zone.name} (week of ${weekLabel}).`,
              'CELL_REPORT_PACKAGE_SLA',
              { orgUnitId: zone.id, periodStart: priorWeekStart.toISOString() },
            );
            if (zone.leader?.email) {
              const subject = `${churchName} — zone report package overdue`;
              const body = `Please submit the weekly report package for ${zone.name}.`;
              await this.email.send({
                to: zone.leader.email,
                subject,
                body,
                html: `<p>Please submit the weekly report package for <strong>${zone.name}</strong>.</p>`,
                churchId,
              });
            }
            count += 1;
        }
      }

      if (now >= branchDueAt) {
        const branches = await this.prisma.cellBranch.findMany({
          where: { churchId, zoneOrgUnitId: zone.id },
          select: { id: true, name: true, leaderUserId: true, leader: { select: { id: true, email: true } } },
        });
        for (const branch of branches) {
          if (!branch.leaderUserId) continue;
          const report = await this.prisma.cellReport.findFirst({
            where: {
              churchId,
              branchId: branch.id,
              submittedAt: { gte: priorWeekStart, lt: priorWeekEnd },
              form: { kind: 'WEEKLY_REPORT' },
            },
          });
          if (!report) {
            const dedupeKey = this.slaDedupeKey('branch', churchId, branch.id, weekLabel);
            const first = await this.cache.setIfAbsent(dedupeKey, SLA_DEDUPE_TTL_SEC);
            if (!first) continue;
            await this.notify(
              churchId,
              branch.leaderUserId,
              'Cell weekly report overdue',
              `Submit a cell report for ${branch.name} (week of ${weekLabel}).`,
              'CELL_REPORT_SLA',
              { branchId: branch.id, periodStart: priorWeekStart.toISOString() },
            );
            count += 1;
          }
        }
      }
    }
    return count;
  }

  private async notify(
    churchId: string,
    userId: string,
    title: string,
    body: string,
    kind: string,
    data: Record<string, string>,
  ) {
    await this.prisma.notification.create({
      data: {
        churchId,
        userId,
        title,
        body: body.slice(0, 2000),
        type: 'GENERAL',
        data: { kind, ...data },
      },
    });
  }
}