import { Injectable, Logger } from '@nestjs/common';
import { WORKFORCE_OVERSIGHT_UNIT_NAME } from '@church-hub/shared-types';
import { PrismaService } from '../../prisma/prisma.module';
import { isUnitDeputyRole } from './service-unit-leader-roles';

@Injectable()
export class WorkforceAlertService {
  private readonly logger = new Logger(WorkforceAlertService.name);

  constructor(private readonly prisma: PrismaService) {}

  async leaderUserIds(churchId: string): Promise<string[]> {
    const leaders = await this.prisma.serviceUnitLeader.findMany({
      where: {
        serviceUnit: { churchId, isActive: true, name: WORKFORCE_OVERSIGHT_UNIT_NAME },
      },
      select: { isUnitAdmin: true, role: true, member: { select: { userId: true } } },
    });
    const ids = new Set<string>();
    for (const leader of leaders) {
      if (!leader.member.userId) continue;
      if (leader.isUnitAdmin || isUnitDeputyRole(leader.role)) ids.add(leader.member.userId);
    }
    return [...ids];
  }

  async notifyLeaders(
    churchId: string,
    input: {
      type: 'WORKFORCE_ATTENDANCE' | 'WORKFORCE_MEETING_REPORT' | 'WORKFORCE_CALENDAR';
      title: string;
      body: string;
      actorUserId?: string;
      data?: Record<string, string>;
    },
  ) {
    try {
      const userIds = (await this.leaderUserIds(churchId)).filter((id) => id !== input.actorUserId);
      if (userIds.length === 0) return;
      await this.prisma.notification.createMany({
        data: userIds.map((userId) => ({
          churchId,
          userId,
          title: input.title,
          body: input.body.slice(0, 500),
          type: input.type,
          data: input.data ?? {},
        })),
      });
    } catch (error) {
      this.logger.warn(`Workforce alert was not saved: ${(error as Error).message}`);
    }
  }
}
