import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/current-user.decorator';
import { EmailAdapter } from '../notifications/adapters/email.adapter';
import { SmsAdapter } from '../notifications/adapters/sms.adapter';
import { shouldEmailFirstUnread } from '../service-units/workforce-phase3.util';
import { MinistryCellsAccessService } from './ministry-cells-access.service';
import {
  buildWsfCalendar,
  canOpenWsfThread,
  fillInvite,
  inviteChannels,
} from './wsf-phase5.util';

type Person = { id: string; name: string; email: string; kind: string };

@Injectable()
export class WsfPhase5Service {
  private readonly logger = new Logger(WsfPhase5Service.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MinistryCellsAccessService,
    private readonly email: EmailAdapter,
    private readonly sms: SmsAdapter,
  ) {}

  private pairIds(a: string, b: string): [string, string] {
    return a < b ? [a, b] : [b, a];
  }

  private async cellBranch(user: AuthUser, churchId: string) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (ctx.role !== 'cellLeader') {
      throw new ForbiddenException('WSF Connect is limited to this cell’s minister, assistant, and secretary');
    }
    const branchId = ctx.leaderBranchId ?? ctx.deputyBranchIds[0] ?? null;
    if (!branchId) throw new NotFoundException('Cell not found');
    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      select: { id: true, name: true, provinceId: true },
    });
    if (!branch) throw new NotFoundException('Cell not found');
    return branch;
  }

  private async directory(churchId: string, branchId: string) {
    const [staff, branch, assigned, cellLeaders] = await Promise.all([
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
      this.prisma.cellBranch.findFirst({
        where: { id: branchId, churchId },
        select: {
          province: {
            select: {
              leader: { select: { id: true, firstName: true, lastName: true, email: true, isActive: true } },
            },
          },
        },
      }),
      this.prisma.cellWorkforceContact.findMany({
        where: { churchId, branchId },
        select: { user: { select: { id: true, firstName: true, lastName: true, email: true, isActive: true } } },
      }),
      this.prisma.user.findMany({
        where: {
          churchId,
          isActive: true,
          OR: [
            { cellBranchesLed: { some: { churchId } } },
            { cellLeadershipDeputies: { some: { churchId, scope: 'BRANCH' } } },
          ],
        },
        select: { id: true, firstName: true, lastName: true, email: true },
      }),
    ]);
    const people = new Map<string, Person>();
    const contactIds = new Set<string>();
    for (const person of staff) {
      const names = person.roles.map((row) => row.role.name);
      people.set(person.id, {
        id: person.id,
        name: `${person.firstName} ${person.lastName}`.trim(),
        email: person.email,
        kind: names.includes('PASTOR') ? 'Pastor' : 'Church Admin',
      });
      contactIds.add(person.id);
    }
    const provincial = branch?.province?.leader;
    if (provincial?.isActive) {
      if (!people.has(provincial.id)) {
        people.set(provincial.id, {
          id: provincial.id,
          name: `${provincial.firstName} ${provincial.lastName}`.trim(),
          email: provincial.email,
          kind: 'Provincial leader',
        });
      }
      contactIds.add(provincial.id);
    }
    for (const row of assigned) {
      if (!row.user.isActive) continue;
      if (!people.has(row.user.id)) {
        people.set(row.user.id, {
          id: row.user.id,
          name: `${row.user.firstName} ${row.user.lastName}`.trim(),
          email: row.user.email,
          kind: 'Workforce leader',
        });
      }
      contactIds.add(row.user.id);
    }
    const cellLeaderIds = new Set(cellLeaders.map((person) => person.id));
    for (const person of cellLeaders) {
      if (people.has(person.id)) continue;
      people.set(person.id, {
        id: person.id,
        name: `${person.firstName} ${person.lastName}`.trim(),
        email: person.email,
        kind: 'Cell leader',
      });
    }
    return { people, contactIds, cellLeaderIds };
  }

  async calendar(user: AuthUser, churchId: string, month: string) {
    const branch = await this.cellBranch(user, churchId);
    if (!/^\d{4}-\d{2}$/.test(month)) throw new BadRequestException('Choose a month');
    const [year, monthIndex] = month.split('-').map(Number);
    const from = new Date(Date.UTC(year, monthIndex - 1, 1));
    const to = new Date(Date.UTC(year, monthIndex, 1));
    const [members, events] = await Promise.all([
      this.prisma.cellBranchMember.findMany({
        where: { churchId, branchId: branch.id, member: { deletedAt: null } },
        select: {
          member: {
            select: {
              firstName: true,
              lastName: true,
              dateOfBirth: true,
              specialOccasion: true,
              specialOccasionDate: true,
            },
          },
        },
      }),
      this.prisma.churchCalendarEvent.findMany({
        where: { churchId, startsAt: { gte: from, lt: to } },
        select: { title: true, kind: true, startsAt: true },
      }),
    ]);
    return buildWsfCalendar({
      month,
      members: members.map((row) => row.member),
      events,
    });
  }

  async recipients(user: AuthUser, churchId: string) {
    const branch = await this.cellBranch(user, churchId);
    const directory = await this.directory(churchId, branch.id);
    return [...directory.people.values()]
      .filter((person) => person.id !== user.userId && directory.contactIds.has(person.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async assertPair(churchId: string, branchId: string, senderId: string, recipientId: string) {
    if (senderId === recipientId) throw new BadRequestException('Choose another person');
    const directory = await this.directory(churchId, branchId);
    const recipient = await this.prisma.user.findFirst({
      where: { id: recipientId, churchId, isActive: true },
      select: { id: true },
    });
    if (!recipient) throw new NotFoundException('Person not found');
    const allowed = canOpenWsfThread({
      senderIsCellLeader: directory.cellLeaderIds.has(senderId),
      senderIsContact: directory.contactIds.has(senderId),
      recipientIsCellLeader: directory.cellLeaderIds.has(recipientId),
      recipientIsContact: directory.contactIds.has(recipientId),
    });
    if (!allowed) {
      throw new ForbiddenException('This conversation stays with church admins, pastors, the provincial leader, and assigned leaders');
    }
    return directory;
  }

  private async replyDirectory(churchId: string) {
    const [staff, provinces, assigned, cellLeaders] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          churchId,
          isActive: true,
          roles: { some: { role: { name: { in: ['ADMIN', 'PASTOR'] } } } },
        },
        select: { id: true, firstName: true, lastName: true, email: true, roles: { select: { role: { select: { name: true } } } } },
      }),
      this.prisma.cellProvince.findMany({
        where: { churchId, leader: { isActive: true } },
        select: { leader: { select: { id: true, firstName: true, lastName: true, email: true } } },
      }),
      this.prisma.cellWorkforceContact.findMany({
        where: { churchId, user: { isActive: true } },
        select: { user: { select: { id: true, firstName: true, lastName: true, email: true } } },
      }),
      this.prisma.user.findMany({
        where: {
          churchId,
          isActive: true,
          OR: [
            { cellBranchesLed: { some: { churchId } } },
            { cellLeadershipDeputies: { some: { churchId, scope: 'BRANCH' } } },
          ],
        },
        select: { id: true, firstName: true, lastName: true, email: true },
      }),
    ]);
    const people = new Map<string, Person>();
    const contactIds = new Set<string>();
    for (const person of staff) {
      const names = person.roles.map((row) => row.role.name);
      people.set(person.id, {
        id: person.id,
        name: `${person.firstName} ${person.lastName}`.trim(),
        email: person.email,
        kind: names.includes('PASTOR') ? 'Pastor' : 'Church Admin',
      });
      contactIds.add(person.id);
    }
    for (const province of provinces) {
      const leader = province.leader;
      if (!leader) continue;
      if (!people.has(leader.id)) {
        people.set(leader.id, {
          id: leader.id,
          name: `${leader.firstName} ${leader.lastName}`.trim(),
          email: leader.email,
          kind: 'Provincial leader',
        });
      }
      contactIds.add(leader.id);
    }
    for (const row of assigned) {
      if (!people.has(row.user.id)) {
        people.set(row.user.id, {
          id: row.user.id,
          name: `${row.user.firstName} ${row.user.lastName}`.trim(),
          email: row.user.email,
          kind: 'Workforce leader',
        });
      }
      contactIds.add(row.user.id);
    }
    const cellLeaderIds = new Set(cellLeaders.map((person) => person.id));
    for (const person of cellLeaders) {
      if (!people.has(person.id)) {
        people.set(person.id, {
          id: person.id,
          name: `${person.firstName} ${person.lastName}`.trim(),
          email: person.email,
          kind: 'Cell leader',
        });
      }
    }
    return { people, contactIds, cellLeaderIds };
  }

  private async messagingContext(user: AuthUser, churchId: string) {
    try {
      const branch = await this.cellBranch(user, churchId);
      return this.directory(churchId, branch.id);
    } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
      const directory = await this.replyDirectory(churchId);
      if (!directory.contactIds.has(user.userId)) {
        throw new ForbiddenException('WSF messages stay with this cell and its church leaders');
      }
      return directory;
    }
  }

  async threads(user: AuthUser, churchId: string) {
    const directory = await this.messagingContext(user, churchId);
    const rows = await this.prisma.conversation.findMany({
      where: { churchId, OR: [{ participantAId: user.userId }, { participantBId: user.userId }] },
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { lastMessageAt: 'desc' },
      take: 50,
    });
    return rows.flatMap((row) => {
      const otherId = row.participantAId === user.userId ? row.participantBId : row.participantAId;
      const allowed = canOpenWsfThread({
        senderIsCellLeader: directory.cellLeaderIds.has(user.userId),
        senderIsContact: directory.contactIds.has(user.userId),
        recipientIsCellLeader: directory.cellLeaderIds.has(otherId),
        recipientIsContact: directory.contactIds.has(otherId),
      });
      if (!allowed) return [];
      const person = directory.people.get(otherId);
      return [{
        id: row.id,
        personName: person?.name ?? 'Church leader',
        personKind: person?.kind ?? 'Leader',
        lastBody: row.messages[0]?.body ?? '',
      }];
    });
  }

  async openThread(user: AuthUser, churchId: string, recipientUserId: string) {
    const branch = await this.cellBranch(user, churchId);
    await this.assertPair(churchId, branch.id, user.userId, recipientUserId);
    const [participantAId, participantBId] = this.pairIds(user.userId, recipientUserId);
    const existing = await this.prisma.conversation.findUnique({
      where: { churchId_participantAId_participantBId: { churchId, participantAId, participantBId } },
    });
    if (existing) return existing;
    return this.prisma.conversation.create({ data: { churchId, participantAId, participantBId } });
  }

  async messages(user: AuthUser, churchId: string, conversationId: string) {
    const conversation = await this.ownedConversation(churchId, conversationId, user.userId);
    const directory = await this.messagingContext(user, churchId);
    const otherId = conversation.participantAId === user.userId ? conversation.participantBId : conversation.participantAId;
    const allowed = canOpenWsfThread({
      senderIsCellLeader: directory.cellLeaderIds.has(user.userId),
      senderIsContact: directory.contactIds.has(user.userId),
      recipientIsCellLeader: directory.cellLeaderIds.has(otherId),
      recipientIsContact: directory.contactIds.has(otherId),
    });
    if (!allowed) throw new ForbiddenException('This conversation stays with church admins, pastors, the provincial leader, and assigned leaders');
    const messages = await this.prisma.conversationMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    await this.prisma.conversationMessage.updateMany({
      where: { conversationId, senderId: { not: user.userId }, readAt: null },
      data: { readAt: new Date() },
    });
    return messages.map((message) => ({
      id: message.id,
      body: message.body,
      mine: message.senderId === user.userId,
      createdAt: message.createdAt.toISOString(),
    }));
  }

  async sendMessage(user: AuthUser, churchId: string, conversationId: string, body: string) {
    const conversation = await this.ownedConversation(churchId, conversationId, user.userId);
    const directory = await this.messagingContext(user, churchId);
    const recipientId = conversation.participantAId === user.userId ? conversation.participantBId : conversation.participantAId;
    const allowed = canOpenWsfThread({
      senderIsCellLeader: directory.cellLeaderIds.has(user.userId),
      senderIsContact: directory.contactIds.has(user.userId),
      recipientIsCellLeader: directory.cellLeaderIds.has(recipientId),
      recipientIsContact: directory.contactIds.has(recipientId),
    });
    if (!allowed) {
      throw new ForbiddenException('This conversation stays with church admins, pastors, the provincial leader, and assigned leaders');
    }
    const unread = await this.prisma.conversationMessage.count({
      where: { conversationId, senderId: user.userId, readAt: null },
    });
    const message = await this.prisma.conversationMessage.create({
      data: { conversationId, senderId: user.userId, body },
    });
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: new Date() },
    });
    const sender = directory.people.get(user.userId);
    await this.prisma.notification.create({
      data: {
        churchId,
        userId: recipientId,
        title: `Message from ${sender?.name ?? 'a cell leader'}`,
        body: body.slice(0, 200),
        type: 'WSF_MESSAGE',
        data: { conversationId },
      },
    });
    if (shouldEmailFirstUnread(unread)) {
      const recipient = directory.people.get(recipientId);
      if (recipient?.email) {
        try {
          await this.email.send({
            to: recipient.email,
            subject: `New message from ${sender?.name ?? 'a cell leader'}`,
            body: body.slice(0, 200),
            churchId,
            purpose: 'connect',
          });
        } catch (error) {
          this.logger.warn(`WSF message email was not sent: ${(error as Error).message}`);
        }
      }
    }
    return message;
  }

  private async ownedConversation(churchId: string, conversationId: string, userId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        churchId,
        OR: [{ participantAId: userId }, { participantBId: userId }],
      },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');
    return conversation;
  }

  async invite(user: AuthUser, churchId: string) {
    const branch = await this.cellBranch(user, churchId);
    const row = await this.prisma.cellWsfInvite.findUnique({ where: { branchId: branch.id } });
    return {
      body: row?.body ?? 'Hello {{name}}, you are invited by {{church}}.',
      scheduledAt: row?.scheduledAt?.toISOString() ?? null,
    };
  }

  async saveInvite(user: AuthUser, churchId: string, body: string) {
    const branch = await this.cellBranch(user, churchId);
    return this.prisma.cellWsfInvite.upsert({
      where: { branchId: branch.id },
      create: { churchId, branchId: branch.id, body },
      update: { body },
      select: { body: true, scheduledAt: true },
    });
  }

  async sendInvite(user: AuthUser, churchId: string, when?: string) {
    const branch = await this.cellBranch(user, churchId);
    const saved = await this.prisma.cellWsfInvite.findUnique({ where: { branchId: branch.id } });
    const body = saved?.body?.trim();
    if (!body) throw new BadRequestException('Save the invitation before sending it');
    if (when) {
      const scheduledAt = new Date(when);
      if (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
        throw new BadRequestException('Choose a future date and time');
      }
      await this.prisma.cellWsfInvite.upsert({
        where: { branchId: branch.id },
        create: { churchId, branchId: branch.id, body, scheduledAt },
        update: { scheduledAt, sentAt: null },
      });
      return { scheduled: true, scheduledAt: scheduledAt.toISOString() };
    }
    await this.deliverInvite(churchId, branch.id, body);
    await this.prisma.cellWsfInvite.update({
      where: { branchId: branch.id },
      data: { sentAt: new Date(), scheduledAt: null },
    });
    return { scheduled: false };
  }

  async runDueInvites() {
    const due = await this.prisma.cellWsfInvite.findMany({
      where: { scheduledAt: { lte: new Date() }, body: { not: '' } },
      select: { id: true, churchId: true, branchId: true, body: true },
    });
    for (const invite of due) {
      try {
        await this.deliverInvite(invite.churchId, invite.branchId, invite.body);
        await this.prisma.cellWsfInvite.update({
          where: { id: invite.id },
          data: { sentAt: new Date(), scheduledAt: null },
        });
      } catch (error) {
        this.logger.warn(`WSF invite was not sent: ${(error as Error).message}`);
      }
    }
    return { sent: due.length };
  }

  private async deliverInvite(churchId: string, branchId: string, body: string) {
    const [church, members, whatsAppConnected] = await Promise.all([
      this.prisma.church.findFirst({ where: { id: churchId }, select: { name: true } }),
      this.prisma.cellBranchMember.findMany({
        where: { churchId, branchId, member: { deletedAt: null } },
        select: {
          member: {
            select: { firstName: true, email: true, phone: true, cellPhone: true, userId: true },
          },
        },
      }),
      this.sms.isWhatsAppConnected(),
    ]);
    if (members.length === 0) throw new BadRequestException('This cell has no members to invite');
    const churchName = church?.name ?? 'your church';
    for (const row of members) {
      const member = row.member;
      const text = fillInvite(body, member.firstName, churchName);
      const phone = member.phone || member.cellPhone;
      const channels = inviteChannels({ hasPhone: Boolean(phone), whatsAppConnected });
      if (member.userId && channels.includes('IN_APP')) {
        await this.prisma.notification.create({
          data: {
            churchId,
            userId: member.userId,
            title: `${churchName} invitation`,
            body: text.slice(0, 500),
            type: 'WSF_INVITE',
            data: { branchId },
          },
        });
      }
      if (member.email && channels.includes('EMAIL')) {
        try {
          await this.email.send({
            to: member.email,
            subject: `${churchName} invitation`,
            body: text,
            churchId,
            purpose: 'connect',
          });
        } catch (error) {
          this.logger.warn(`Invite email was not sent: ${(error as Error).message}`);
        }
      }
      if (phone && channels.includes('WHATSAPP')) {
        await this.sms.sendWhatsApp({ to: phone, body: text, churchId });
      }
    }
  }

  async listWorkforceContacts(user: AuthUser, churchId: string, branchId: string) {
    await this.access.assertLeadership(user, churchId);
    await this.prisma.cellBranch.findFirstOrThrow({ where: { id: branchId, churchId } }).catch(() => {
      throw new NotFoundException('Cell not found');
    });
    const rows = await this.prisma.cellWorkforceContact.findMany({
      where: { churchId, branchId },
      select: { id: true, user: { select: { id: true, firstName: true, lastName: true, email: true } } },
      orderBy: { assignedAt: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      userId: row.user.id,
      name: `${row.user.firstName} ${row.user.lastName}`.trim(),
      email: row.user.email,
    }));
  }

  async assignWorkforceContact(user: AuthUser, churchId: string, branchId: string, userId: string) {
    await this.access.assertLeadership(user, churchId);
    const branch = await this.prisma.cellBranch.findFirst({ where: { id: branchId, churchId }, select: { id: true } });
    if (!branch) throw new NotFoundException('Cell not found');
    const person = await this.prisma.user.findFirst({
      where: { id: userId, churchId, isActive: true },
      select: { id: true },
    });
    if (!person) throw new NotFoundException('Person not found');
    return this.prisma.cellWorkforceContact.upsert({
      where: { branchId_userId: { branchId, userId } },
      create: { churchId, branchId, userId, assignedByUserId: user.userId },
      update: {},
      select: { id: true, userId: true },
    });
  }

  async removeWorkforceContact(user: AuthUser, churchId: string, branchId: string, contactId: string) {
    await this.access.assertLeadership(user, churchId);
    const row = await this.prisma.cellWorkforceContact.findFirst({
      where: { id: contactId, churchId, branchId },
      select: { id: true },
    });
    if (!row) throw new NotFoundException('Assigned leader not found');
    await this.prisma.cellWorkforceContact.delete({ where: { id: row.id } });
    return { ok: true };
  }
}
