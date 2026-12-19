import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/current-user.decorator';
import { EmailAdapter } from '../notifications/adapters/email.adapter';
import { SmsAdapter } from '../notifications/adapters/sms.adapter';
import { trySendWhatsApp } from '../notifications/try-send-whatsapp';
import { MinistryCellsAccessService } from './ministry-cells-access.service';
import { buildWorkforceCalendar } from '../service-units/workforce-phase3.util';

@Injectable()
export class WsfConnectService {
  private readonly logger = new Logger(WsfConnectService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MinistryCellsAccessService,
    private readonly email: EmailAdapter,
    private readonly sms: SmsAdapter,
  ) {}

  private pair(a: string, b: string): [string, string] {
    return a < b ? [a, b] : [b, a];
  }

  private async cell(user: AuthUser, churchId: string) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (ctx.role !== 'cellLeader') {
      throw new ForbiddenException('WSF Connect is limited to this cell’s minister, assistant, and secretary');
    }
    const branchId = ctx.leaderBranchId ?? ctx.deputyBranchIds[0];
    if (!branchId) throw new NotFoundException('Cell not found');
    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      select: { id: true, name: true, province: { select: { leaderUserId: true } } },
    });
    if (!branch) throw new NotFoundException('Cell not found');
    return branch;
  }

  private async allowedIds(churchId: string, branchId: string, provinceLeaderId: string | null) {
    const [staff, contacts] = await Promise.all([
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
      this.prisma.cellWorkforceContact.findMany({
        where: { churchId, branchId },
        select: { user: { select: { id: true, firstName: true, lastName: true, email: true, isActive: true } } },
      }),
    ]);
    const people = new Map<string, { id: string; name: string; email: string; kind: string }>();
    for (const person of staff) {
      const names = person.roles.map((row) => row.role.name);
      people.set(person.id, {
        id: person.id,
        name: `${person.firstName} ${person.lastName}`.trim(),
        email: person.email,
        kind: names.includes('PASTOR') ? 'Pastor' : 'Church Admin',
      });
    }
    if (provinceLeaderId) {
      const leader = await this.prisma.user.findFirst({
        where: { id: provinceLeaderId, churchId, isActive: true },
        select: { id: true, firstName: true, lastName: true, email: true },
      });
      if (leader && !people.has(leader.id)) {
        people.set(leader.id, {
          id: leader.id,
          name: `${leader.firstName} ${leader.lastName}`.trim(),
          email: leader.email,
          kind: 'Provincial Leader',
        });
      }
    }
    for (const row of contacts) {
      if (!row.user.isActive || people.has(row.user.id)) continue;
      people.set(row.user.id, {
        id: row.user.id,
        name: `${row.user.firstName} ${row.user.lastName}`.trim(),
        email: row.user.email,
        kind: 'Assigned leader',
      });
    }
    return people;
  }

  async replyAccess(user: AuthUser, churchId: string) {
    if (!user.churchId || user.churchId !== churchId) return { show: false, canAssign: false };
    const ctx = await this.access.resolveRole(user, churchId);
    if (
      ctx.role === 'admin' ||
      ctx.role === 'pastor' ||
      ctx.role === 'wsfAdmin' ||
      ctx.role === 'wsfLeadPastor'
    ) {
      return { show: true, canAssign: true };
    }
    if (ctx.role === 'provincialLeader' && !ctx.isDeputy) return { show: true, canAssign: false };
    if (ctx.role === 'cellLeader' && !ctx.isDeputy) return { show: true, canAssign: false };
    if (ctx.role === 'cellLeader' && (ctx.deputyRole === 'ASSISTANT' || ctx.deputyRole === 'SECRETARY')) {
      return { show: true, canAssign: false };
    }
    return { show: false, canAssign: false };
  }

  async unreadCount(user: AuthUser, churchId: string) {
    const access = await this.replyAccess(user, churchId);
    if (!access.show) return { count: 0 };
    const count = await this.prisma.conversationMessage.count({
      where: {
        readAt: null,
        senderId: { not: user.userId },
        conversation: {
          churchId,
          subject: { startsWith: 'wsf:' },
          OR: [{ participantAId: user.userId }, { participantBId: user.userId }],
        },
      },
    });
    return { count };
  }

  async recipients(user: AuthUser, churchId: string) {
    const branch = await this.cell(user, churchId);
    const people = await this.allowedIds(churchId, branch.id, branch.province?.leaderUserId ?? null);
    return [...people.values()].filter((person) => person.id !== user.userId).sort((a, b) => a.name.localeCompare(b.name));
  }

  private async assertPair(user: AuthUser, churchId: string, otherId: string, branchId: string) {
    const branch = await this.prisma.cellBranch.findFirst({
      where: { id: branchId, churchId },
      select: { id: true, leaderUserId: true, province: { select: { leaderUserId: true } } },
    });
    if (!branch) throw new NotFoundException('Cell not found');
    const people = await this.allowedIds(churchId, branch.id, branch.province?.leaderUserId ?? null);
    const ctx = await this.access.resolveRole(user, churchId);
    const senderIsCell = ctx.role === 'cellLeader' && (ctx.leaderBranchId === branch.id || ctx.deputyBranchIds.includes(branch.id));
    const senderIsContact =
      people.has(user.userId) ||
      ctx.role === 'admin' ||
      ctx.role === 'pastor' ||
      ctx.role === 'wsfAdmin' ||
      ctx.role === 'wsfLeadPastor' ||
      ctx.role === 'provincialLeader';
    const otherIsCellLeader = branch.leaderUserId === otherId || (await this.prisma.cellLeadershipDeputy.findFirst({
      where: { churchId, branchId: branch.id, userId: otherId },
      select: { id: true },
    }));
    if (senderIsCell && people.has(otherId)) return people;
    if (senderIsContact && otherIsCellLeader) return people;
    throw new ForbiddenException('This conversation stays with the cell leaders and the Connect list');
  }

  async threads(user: AuthUser, churchId: string) {
    const rows = await this.prisma.conversation.findMany({
      where: {
        churchId,
        subject: { startsWith: 'wsf:' },
        OR: [{ participantAId: user.userId }, { participantBId: user.userId }],
      },
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { lastMessageAt: 'desc' },
      take: 50,
    });
    const visible = [];
    for (const row of rows) {
      const branchId = row.subject?.slice(4) ?? '';
      const otherId = row.participantAId === user.userId ? row.participantBId : row.participantAId;
      try {
        const people = await this.assertPair(user, churchId, otherId, branchId);
        const person = people.get(otherId);
        visible.push({
          id: row.id,
          personName: person?.name ?? 'Cell leader',
          personKind: person?.kind ?? 'WSF',
          lastBody: row.messages[0]?.body ?? '',
        });
      } catch {
        continue;
      }
    }
    return visible;
  }

  async openThread(user: AuthUser, churchId: string, recipientUserId: string) {
    const branch = await this.cell(user, churchId);
    await this.assertPair(user, churchId, recipientUserId, branch.id);
    const [participantAId, participantBId] = this.pair(user.userId, recipientUserId);
    const subject = `wsf:${branch.id}`;
    const existing = await this.prisma.conversation.findUnique({
      where: { churchId_participantAId_participantBId: { churchId, participantAId, participantBId } },
    });
    if (existing) {
      if (!existing.subject?.startsWith('wsf:')) {
        return this.prisma.conversation.update({ where: { id: existing.id }, data: { subject } });
      }
      return existing;
    }
    return this.prisma.conversation.create({
      data: { churchId, participantAId, participantBId, subject },
    });
  }

  private async conversationFor(user: AuthUser, churchId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        churchId,
        subject: { startsWith: 'wsf:' },
        OR: [{ participantAId: user.userId }, { participantBId: user.userId }],
      },
    });
    if (!conversation?.subject) throw new NotFoundException('Conversation not found');
    const otherId = conversation.participantAId === user.userId ? conversation.participantBId : conversation.participantAId;
    const people = await this.assertPair(user, churchId, otherId, conversation.subject.slice(4));
    return { conversation, otherId, people };
  }

  async messages(user: AuthUser, churchId: string, conversationId: string) {
    const { conversation } = await this.conversationFor(user, churchId, conversationId);
    const rows = await this.prisma.conversationMessage.findMany({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    await this.prisma.conversationMessage.updateMany({
      where: { conversationId: conversation.id, senderId: { not: user.userId }, readAt: null },
      data: { readAt: new Date() },
    });
    return rows.map((row) => ({
      id: row.id,
      body: row.body,
      mine: row.senderId === user.userId,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async sendMessage(user: AuthUser, churchId: string, conversationId: string, body: string) {
    const { conversation, otherId, people } = await this.conversationFor(user, churchId, conversationId);
    const unread = await this.prisma.conversationMessage.count({
      where: { conversationId: conversation.id, senderId: user.userId, readAt: null },
    });
    const message = await this.prisma.conversationMessage.create({
      data: { conversationId: conversation.id, senderId: user.userId, body },
    });
    await this.prisma.conversation.update({
      where: { id: conversation.id },
      data: { lastMessageAt: new Date() },
    });
    const sender = people.get(user.userId);
    await this.prisma.notification.create({
      data: {
        churchId,
        userId: otherId,
        title: `Message from ${sender?.name ?? 'WSF'}`,
        body: body.slice(0, 200),
        type: 'WSF_CONNECT',
        data: { conversationId: conversation.id },
      },
    });
    if (unread === 0) {
      const recipient = people.get(otherId) ?? (await this.prisma.user.findFirst({
        where: { id: otherId, churchId },
        select: { email: true },
      }));
      const email = recipient && 'email' in recipient ? recipient.email : null;
      if (email) {
        try {
          await this.email.send({
            to: email,
            subject: `New message from ${sender?.name ?? 'WSF'}`,
            body: body.slice(0, 200),
            churchId,
            purpose: 'connect',
          });
        } catch (error) {
          this.logger.warn(`WSF connect email was not sent: ${(error as Error).message}`);
        }
      }
    }
    return message;
  }

  async calendar(user: AuthUser, churchId: string, month: string) {
    if (!/^\d{4}-\d{2}$/.test(month)) throw new BadRequestException('Choose a month');
    const branch = await this.cell(user, churchId);
    const [year, monthIndex] = month.split('-').map(Number);
    const from = new Date(Date.UTC(year, monthIndex - 1, 1));
    const to = new Date(Date.UTC(year, monthIndex, 1));
    const [members, events] = await Promise.all([
      this.prisma.cellBranchMember.findMany({
        where: { churchId, branchId: branch.id, member: { deletedAt: null } },
        select: { member: { select: { firstName: true, lastName: true, dateOfBirth: true } } },
      }),
      this.prisma.churchCalendarEvent.findMany({
        where: { churchId, startsAt: { gte: from, lt: to } },
        select: { title: true, startsAt: true },
      }),
    ]);
    return buildWorkforceCalendar({
      month,
      members: members.map((row) => ({
        firstName: row.member.firstName,
        lastName: row.member.lastName,
        dateOfBirth: row.member.dateOfBirth,
        specialOccasion: null,
        specialOccasionDate: null,
      })),
      meetings: events.map((event) => ({ title: 'Church event', unitName: event.title, startsAt: event.startsAt })),
    });
  }

  async invite(user: AuthUser, churchId: string) {
    const branch = await this.cell(user, churchId);
    const row = await this.prisma.cellWsfInvite.findUnique({ where: { branchId: branch.id } });
    return { body: row?.body ?? '', scheduledAt: row?.scheduledAt?.toISOString() ?? null };
  }

  async sendInvite(user: AuthUser, churchId: string, input: { body: string; sendAt?: string }) {
    const branch = await this.cell(user, churchId);
    const sendAt = input.sendAt ? new Date(input.sendAt) : null;
    if (sendAt && Number.isNaN(sendAt.getTime())) throw new BadRequestException('Choose a date and time');
    const saved = await this.prisma.cellWsfInvite.upsert({
      where: { branchId: branch.id },
      create: {
        churchId,
        branchId: branch.id,
        body: input.body,
        scheduledAt: sendAt && sendAt.getTime() > Date.now() ? sendAt : null,
      },
      update: {
        body: input.body,
        scheduledAt: sendAt && sendAt.getTime() > Date.now() ? sendAt : null,
      },
    });
    if (saved.scheduledAt) return { scheduled: true, scheduledAt: saved.scheduledAt.toISOString() };
    const sent = await this.deliverInvite(churchId, branch.id, branch.name, input.body);
    await this.prisma.cellWsfInvite.update({ where: { id: saved.id }, data: { sentAt: new Date(), scheduledAt: null } });
    return { scheduled: false, sent };
  }

  async sendDueInvites() {
    const due = await this.prisma.cellWsfInvite.findMany({
      where: { scheduledAt: { lte: new Date() } },
      include: { branch: { select: { name: true } } },
    });
    for (const row of due) {
      await this.deliverInvite(row.churchId, row.branchId, row.branch.name, row.body);
      await this.prisma.cellWsfInvite.update({
        where: { id: row.id },
        data: { scheduledAt: null, sentAt: new Date() },
      });
    }
    return { sent: due.length };
  }

  private async deliverInvite(churchId: string, branchId: string, cellName: string, body: string) {
    const members = await this.prisma.cellBranchMember.findMany({
      where: { churchId, branchId },
      select: {
        member: { select: { email: true, phone: true, cellPhone: true, userId: true, firstName: true } },
      },
    });
    let sent = 0;
    for (const row of members) {
      const text = body.split('{{name}}').join(row.member.firstName).split('{{cell}}').join(cellName);
      if (row.member.email) {
        try {
          await this.email.send({
            to: row.member.email,
            subject: `${cellName} invitation`,
            body: text,
            churchId,
            purpose: 'connect',
          });
        } catch (error) {
          this.logger.warn(`WSF invite email was not sent: ${(error as Error).message}`);
        }
      }
      if (row.member.userId) {
        await this.prisma.notification.create({
          data: {
            churchId,
            userId: row.member.userId,
            title: `${cellName} invitation`,
            body: text.slice(0, 500),
            type: 'WSF_INVITE',
            data: { branchId },
          },
        });
      }
      await trySendWhatsApp(this.sms, this.logger, {
        to: row.member.phone || row.member.cellPhone,
        body: text,
        churchId,
        label: 'WSF invite',
      });
      sent += 1;
    }
    return sent;
  }

  async assignContact(user: AuthUser, churchId: string, branchId: string, userId: string) {
    await this.access.assertLeadership(user, churchId);
    const [branch, person] = await Promise.all([
      this.prisma.cellBranch.findFirst({ where: { id: branchId, churchId }, select: { id: true } }),
      this.prisma.user.findFirst({ where: { id: userId, churchId, isActive: true }, select: { id: true } }),
    ]);
    if (!branch) throw new NotFoundException('Cell not found');
    if (!person) throw new NotFoundException('Person not found');
    return this.prisma.cellWorkforceContact.upsert({
      where: { branchId_userId: { branchId, userId } },
      create: { churchId, branchId, userId, assignedByUserId: user.userId },
      update: { assignedByUserId: user.userId },
    });
  }
}
