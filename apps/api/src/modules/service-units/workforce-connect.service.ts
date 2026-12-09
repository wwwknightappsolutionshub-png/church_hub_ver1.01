import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.module';
import { ModuleAccessService } from '../access/module-access.service';
import { EmailAdapter } from '../notifications/adapters/email.adapter';
import { WorkforceAlertService } from './workforce-alert.service';
import { WorkforceReportingAssignmentsService } from '../access/workforce-reporting-assignments.service';
import { buildWorkforceCalendar, canOpenWorkforceThread, shouldEmailFirstUnread } from './workforce-phase3.util';

type Directory = {
  workforceLeaderIds: Set<string>;
  churchContactIds: Set<string>;
  people: Map<string, { id: string; name: string; email: string; kind: string }>;
};

@Injectable()
export class WorkforceConnectService {
  private readonly logger = new Logger(WorkforceConnectService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleAccess: ModuleAccessService,
    private readonly email: EmailAdapter,
    private readonly alerts: WorkforceAlertService,
    private readonly reportingAssignments: WorkforceReportingAssignmentsService,
  ) {}

  /** Departmental units this Elders Team leader may act on (reporting assignments). */
  private async leaderReportingUnits(userId: string, churchId: string) {
    const ctx = await this.moduleAccess.resolveContext(userId, churchId);
    if (!ctx?.memberId) {
      throw new ForbiddenException('Workforce calendar requires a linked member profile');
    }
    const oversight = await this.moduleAccess.resolveOversightUnitIds(ctx);
    if (oversight.workforceLeaderUnitIds.length === 0) {
      throw new ForbiddenException('The workforce calendar is limited to Elders Team leaders');
    }
    return this.reportingAssignments.assignedUnitsForMember(churchId, ctx.memberId);
  }

  private pairIds(a: string, b: string): [string, string] {
    return a < b ? [a, b] : [b, a];
  }

  private async access(userId: string, churchId: string) {
    const ctx = await this.moduleAccess.resolveContext(userId, churchId);
    if (!ctx) throw new ForbiddenException('Workforce messages stay inside this church');
    const oversight = await this.moduleAccess.resolveOversightUnitIds(ctx);
    const leader = oversight.workforceLeaderUnitIds.length > 0;
    const churchContact = this.moduleAccess.isChurchStaff(ctx) || ctx.unitAdminUnitIds.length > 0;
    if (!leader && !churchContact) {
      throw new ForbiddenException('Workforce messages stay with Elders Team leaders, unit admins, and church leadership');
    }
    return { leader, churchContact };
  }

  private async directory(churchId: string): Promise<Directory> {
    const [staff, unitAdmins, workforceLeaderIds] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          churchId,
          isActive: true,
          roles: { some: { role: { name: { in: ['ADMIN', 'PASTOR'] } } } },
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          roles: { select: { role: { select: { name: true } } } },
        },
      }),
      this.prisma.serviceUnitLeader.findMany({
        where: { isUnitAdmin: true, serviceUnit: { churchId, isActive: true } },
        select: {
          serviceUnit: { select: { name: true } },
          member: { select: { userId: true, firstName: true, lastName: true, user: { select: { email: true } } } },
        },
      }),
      this.alerts.leaderUserIds(churchId),
    ]);
    const people = new Map<string, { id: string; name: string; email: string; kind: string }>();
    const churchContactIds = new Set<string>();
    for (const person of staff) {
      const names = person.roles.map((row) => row.role.name);
      const kind = names.includes('PASTOR') ? 'Pastor' : 'Church Admin';
      people.set(person.id, {
        id: person.id,
        name: `${person.firstName} ${person.lastName}`.trim(),
        email: person.email,
        kind,
      });
      churchContactIds.add(person.id);
    }
    for (const leader of unitAdmins) {
      const userId = leader.member.userId;
      const email = leader.member.user?.email;
      if (!userId || !email || people.has(userId)) continue;
      people.set(userId, {
        id: userId,
        name: `${leader.member.firstName} ${leader.member.lastName}`.trim(),
        email,
        kind: `Unit Admin · ${leader.serviceUnit.name}`,
      });
      churchContactIds.add(userId);
    }
    if (workforceLeaderIds.length > 0) {
      const namedLeaders = await this.prisma.user.findMany({
        where: { churchId, id: { in: workforceLeaderIds }, isActive: true },
        select: { id: true, firstName: true, lastName: true, email: true },
      });
      for (const person of namedLeaders) {
        if (people.has(person.id)) continue;
        people.set(person.id, {
          id: person.id,
          name: `${person.firstName} ${person.lastName}`.trim(),
          email: person.email,
          kind: 'Workforce',
        });
      }
    }
    return { workforceLeaderIds: new Set(workforceLeaderIds), churchContactIds, people };
  }

  async calendar(userId: string, churchId: string, month: string) {
    if (!/^\d{4}-\d{2}$/.test(month)) throw new BadRequestException('Choose a month');
    const units = await this.leaderReportingUnits(userId, churchId);
    const unitIds = units.map((unit) => unit.id);
    const [year, monthIndex] = month.split('-').map(Number);
    const from = new Date(Date.UTC(year, monthIndex - 1, 1));
    const to = new Date(Date.UTC(year, monthIndex, 1));
    const [members, meetings] = await Promise.all([
      unitIds.length === 0
        ? Promise.resolve([])
        : this.prisma.member.findMany({
            where: {
              churchId,
              deletedAt: null,
              serviceUnitMemberships: { some: { serviceUnitId: { in: unitIds } } },
            },
            select: {
              firstName: true,
              lastName: true,
              dateOfBirth: true,
              specialOccasion: true,
              specialOccasionDate: true,
            },
          }),
      unitIds.length === 0
        ? Promise.resolve([])
        : this.prisma.serviceUnitMeeting.findMany({
            where: {
              churchId,
              serviceUnitId: { in: unitIds },
              startsAt: { gte: from, lt: to },
            },
            select: { title: true, startsAt: true, serviceUnit: { select: { name: true } } },
          }),
    ]);
    return {
      units,
      days: buildWorkforceCalendar({
        month,
        members,
        meetings: meetings.map((meeting) => ({
          title: meeting.title,
          unitName: meeting.serviceUnit.name,
          startsAt: meeting.startsAt,
        })),
      }),
    };
  }

  async createMeeting(
    userId: string,
    churchId: string,
    input: { serviceUnitId: string; title: string; startsAt: string; location?: string },
  ) {
    const allowedUnits = await this.leaderReportingUnits(userId, churchId);
    const unit = allowedUnits.find((row) => row.id === input.serviceUnitId);
    if (!unit) throw new NotFoundException('Service unit not found in your reporting scope');
    const startsAt = new Date(input.startsAt);
    const meeting = await this.prisma.serviceUnitMeeting.create({
      data: {
        churchId,
        serviceUnitId: unit.id,
        title: input.title,
        location: input.location,
        startsAt,
      },
    });
    await this.alerts.notifyLeaders(churchId, {
      type: 'WORKFORCE_CALENDAR',
      title: `${unit.name} calendar updated`,
      body: `${input.title} was added.`,
      actorUserId: userId,
      data: { meetingId: meeting.id, serviceUnitId: unit.id },
    });
    return meeting;
  }

  async recipients(userId: string, churchId: string) {
    const access = await this.access(userId, churchId);
    if (!access.leader) throw new ForbiddenException('Only Elders Team leaders choose who to message');
    const directory = await this.directory(churchId);
    return [...directory.people.values()]
      .filter((person) => person.id !== userId && directory.churchContactIds.has(person.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async assertPair(churchId: string, senderId: string, recipientId: string) {
    if (senderId === recipientId) throw new BadRequestException('Choose another person');
    const access = await this.access(senderId, churchId);
    const directory = await this.directory(churchId);
    const recipient = await this.prisma.user.findFirst({
      where: { id: recipientId, churchId, isActive: true },
      select: { id: true },
    });
    if (!recipient) throw new NotFoundException('Person not found');
    const allowed = canOpenWorkforceThread({
      senderIsWorkforceLeader: access.leader,
      senderIsChurchContact: access.churchContact,
      recipientIsWorkforceLeader: directory.workforceLeaderIds.has(recipientId),
      recipientIsChurchContact: directory.churchContactIds.has(recipientId),
    });
    if (!allowed) throw new ForbiddenException('This conversation is limited to unit admins, church admins, and pastors');
    return directory;
  }

  async unreadCount(userId: string, churchId: string) {
    await this.access(userId, churchId);
    const directory = await this.directory(churchId);
    const rows = await this.prisma.conversation.findMany({
      where: { churchId, OR: [{ participantAId: userId }, { participantBId: userId }] },
      select: { id: true, participantAId: true, participantBId: true },
      take: 50,
    });
    const ids = rows.flatMap((row) => {
      const otherId = row.participantAId === userId ? row.participantBId : row.participantAId;
      const allowed = canOpenWorkforceThread({
        senderIsWorkforceLeader: directory.workforceLeaderIds.has(userId),
        senderIsChurchContact: directory.churchContactIds.has(userId),
        recipientIsWorkforceLeader: directory.workforceLeaderIds.has(otherId),
        recipientIsChurchContact: directory.churchContactIds.has(otherId),
      });
      return allowed ? [row.id] : [];
    });
    if (!ids.length) return { count: 0 };
    const count = await this.prisma.conversationMessage.count({
      where: { conversationId: { in: ids }, senderId: { not: userId }, readAt: null },
    });
    return { count };
  }

  async threads(userId: string, churchId: string) {
    await this.access(userId, churchId);
    const directory = await this.directory(churchId);
    const rows = await this.prisma.conversation.findMany({
      where: { churchId, OR: [{ participantAId: userId }, { participantBId: userId }] },
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { lastMessageAt: 'desc' },
      take: 50,
    });
    return rows.flatMap((row) => {
      const otherId = row.participantAId === userId ? row.participantBId : row.participantAId;
      const senderIsLeader = directory.workforceLeaderIds.has(userId);
      const allowed = canOpenWorkforceThread({
        senderIsWorkforceLeader: senderIsLeader,
        senderIsChurchContact: directory.churchContactIds.has(userId),
        recipientIsWorkforceLeader: directory.workforceLeaderIds.has(otherId),
        recipientIsChurchContact: directory.churchContactIds.has(otherId),
      });
      if (!allowed) return [];
      const person = directory.people.get(otherId);
      return [
        {
          id: row.id,
          personName: person?.name ?? 'Church leader',
          personKind: person?.kind ?? 'Leader',
          lastBody: row.messages[0]?.body ?? '',
          lastAt: row.lastMessageAt?.toISOString() ?? row.createdAt.toISOString(),
        },
      ];
    });
  }

  async openThread(userId: string, churchId: string, recipientUserId: string) {
    await this.assertPair(churchId, userId, recipientUserId);
    const [participantAId, participantBId] = this.pairIds(userId, recipientUserId);
    const existing = await this.prisma.conversation.findUnique({
      where: { churchId_participantAId_participantBId: { churchId, participantAId, participantBId } },
    });
    if (existing) return existing;
    return this.prisma.conversation.create({
      data: { churchId, participantAId, participantBId },
    });
  }

  async messages(userId: string, churchId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        churchId,
        OR: [{ participantAId: userId }, { participantBId: userId }],
      },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');
    const otherId = conversation.participantAId === userId ? conversation.participantBId : conversation.participantAId;
    await this.assertPair(churchId, userId, otherId);
    const messages = await this.prisma.conversationMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    await this.prisma.conversationMessage.updateMany({
      where: { conversationId, senderId: { not: userId }, readAt: null },
      data: { readAt: new Date() },
    });
    return messages.map((message) => ({
      id: message.id,
      senderId: message.senderId,
      body: message.body,
      mine: message.senderId === userId,
      createdAt: message.createdAt.toISOString(),
    }));
  }

  async sendMessage(userId: string, churchId: string, conversationId: string, body: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        churchId,
        OR: [{ participantAId: userId }, { participantBId: userId }],
      },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');
    const recipientId = conversation.participantAId === userId ? conversation.participantBId : conversation.participantAId;
    const directory = await this.assertPair(churchId, userId, recipientId);
    const unread = await this.prisma.conversationMessage.count({
      where: { conversationId, senderId: userId, readAt: null },
    });
    const message = await this.prisma.conversationMessage.create({
      data: { conversationId, senderId: userId, body },
    });
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: new Date() },
    });
    const sender = directory.people.get(userId);
    const preview = body.slice(0, 200);
    await this.prisma.notification.create({
      data: {
        churchId,
        userId: recipientId,
        title: `Message from ${sender?.name ?? 'a church leader'}`,
        body: preview,
        type: 'WORKFORCE_MESSAGE',
        data: { conversationId },
      },
    });
    if (shouldEmailFirstUnread(unread)) {
      const recipient = directory.people.get(recipientId);
      if (recipient?.email) {
        try {
          await this.email.send({
            to: recipient.email,
            subject: `New message from ${sender?.name ?? 'a church leader'}`,
            body: preview,
            churchId,
            purpose: 'connect',
          });
        } catch (error) {
          this.logger.warn(`Workforce message email was not sent: ${(error as Error).message}`);
        }
      }
    }
    return message;
  }

  async notifications(userId: string, churchId: string) {
    const access = await this.access(userId, churchId);
    if (!access.leader) throw new ForbiddenException('Workforce alerts are limited to Elders Team leaders');
    return this.prisma.notification.findMany({
      where: { churchId, userId, type: { startsWith: 'WORKFORCE_' } },
      orderBy: { sentAt: 'desc' },
      take: 50,
      select: { id: true, title: true, body: true, type: true, readAt: true, sentAt: true },
    });
  }

  async markNotificationRead(userId: string, churchId: string, notificationId: string) {
    const access = await this.access(userId, churchId);
    if (!access.leader) throw new ForbiddenException('Workforce alerts are limited to Elders Team leaders');
    const row = await this.prisma.notification.findFirst({
      where: { id: notificationId, churchId, userId, type: { startsWith: 'WORKFORCE_' } },
    });
    if (!row) throw new NotFoundException('Notification not found');
    return this.prisma.notification.update({
      where: { id: row.id },
      data: { readAt: new Date() },
    });
  }
}
