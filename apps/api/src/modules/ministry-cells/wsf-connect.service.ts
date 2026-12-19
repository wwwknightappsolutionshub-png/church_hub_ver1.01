import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/current-user.decorator';
import { EmailAdapter } from '../notifications/adapters/email.adapter';
import { SmsAdapter } from '../notifications/adapters/sms.adapter';
import { trySendWhatsApp } from '../notifications/try-send-whatsapp';
import { MinistryCellsAccessService, type MinistryCellsResolved } from './ministry-cells-access.service';
import { buildWorkforceCalendar } from '../service-units/workforce-phase3.util';
import {
  cellBranchWhereForContext,
  hubScopeRole,
  isMinistryCellsHubManager,
} from './cell-hub-scope.util';

type WsfConnectPerson = { id: string; name: string; email: string; kind: string };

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

  private hubSubject(churchId: string) {
    return `wsf:hub:${churchId}`;
  }

  private parseWsfSubject(
    subject: string,
    churchId: string,
  ): { mode: 'hub' } | { mode: 'branch'; branchId: string } {
    if (subject === this.hubSubject(churchId)) return { mode: 'hub' };
    if (!subject.startsWith('wsf:')) {
      throw new ForbiddenException('This conversation is not part of WSF Connect');
    }
    const branchId = subject.slice(4);
    if (!branchId || branchId.startsWith('hub:')) {
      throw new ForbiddenException('This conversation is not part of WSF Connect');
    }
    return { mode: 'branch', branchId };
  }

  private shouldUseHubConnect(ctx: MinistryCellsResolved): boolean {
    if (isMinistryCellsHubManager(ctx)) return true;
    const scope = hubScopeRole(ctx);
    return scope === 'provincialLeader' || scope === 'districtLeader' || scope === 'zonalLeader';
  }

  private async requireCellBranch(user: AuthUser, churchId: string) {
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (this.shouldUseHubConnect(ctx)) {
      throw new ForbiddenException('This action is limited to a single cell’s minister, assistant, or secretary');
    }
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

  private orgUnitKind(levelKey: string) {
    if (levelKey === 'ZONE') return 'Zonal leader';
    if (levelKey === 'DISTRICT') return 'District leader';
    if (levelKey === 'PROVINCE') return 'Provincial org leader';
    return 'Org leader';
  }

  private async hubRecipientsMap(churchId: string, ctx: MinistryCellsResolved): Promise<Map<string, WsfConnectPerson>> {
    const people = new Map<string, WsfConnectPerson>();
    const branchWhere = cellBranchWhereForContext(churchId, ctx);
    const branches = await this.prisma.cellBranch.findMany({
      where: branchWhere,
      select: { id: true, name: true, leaderUserId: true, provinceId: true },
    });
    const branchIds = branches.map((row) => row.id);
    const provinceIds = Array.from(new Set(branches.map((row) => row.provinceId).filter(Boolean))) as string[];

    const [
      staff,
      deputies,
      contacts,
      provinces,
      orgUnits,
    ] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          churchId,
          isActive: true,
          roles: {
            some: { role: { name: { in: ['ADMIN', 'PASTOR', 'WSF_ADMIN', 'WSF_LEAD_PASTOR'] } } },
          },
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          roles: { select: { role: { select: { name: true } } } },
        },
      }),
      branchIds.length
        ? this.prisma.cellLeadershipDeputy.findMany({
            where: { churchId, branchId: { in: branchIds } },
            select: {
              user: { select: { id: true, firstName: true, lastName: true, email: true, isActive: true } },
              role: true,
            },
          })
        : Promise.resolve([]),
      branchIds.length
        ? this.prisma.cellWorkforceContact.findMany({
            where: { churchId, branchId: { in: branchIds } },
            select: { user: { select: { id: true, firstName: true, lastName: true, email: true, isActive: true } } },
          })
        : Promise.resolve([]),
      provinceIds.length
        ? this.prisma.cellProvince.findMany({
            where: { churchId, id: { in: provinceIds } },
            select: { leaderUserId: true },
          })
        : Promise.resolve([]),
      this.prisma.cellOrgUnit.findMany({
        where: {
          churchId,
          ...(ctx.scopedZoneOrgUnitIds.length &&
          (hubScopeRole(ctx) === 'zonalLeader' || hubScopeRole(ctx) === 'districtLeader')
            ? { id: { in: ctx.scopedZoneOrgUnitIds } }
            : {}),
        },
        select: {
          leaderUserId: true,
          levelKey: true,
          leader: { select: { id: true, firstName: true, lastName: true, email: true, isActive: true } },
        },
      }),
    ]);

    for (const person of staff) {
      const names = person.roles.map((row) => row.role.name);
      let kind = 'Church Admin';
      if (names.includes('WSF_LEAD_PASTOR')) kind = 'WSF Lead Pastor';
      else if (names.includes('WSF_ADMIN')) kind = 'WSF Secretary';
      else if (names.includes('PASTOR')) kind = 'Pastor';
      people.set(person.id, {
        id: person.id,
        name: `${person.firstName} ${person.lastName}`.trim(),
        email: person.email,
        kind,
      });
    }

    for (const branch of branches) {
      if (!branch.leaderUserId || people.has(branch.leaderUserId)) continue;
      const leader = await this.prisma.user.findFirst({
        where: { id: branch.leaderUserId, churchId, isActive: true },
        select: { id: true, firstName: true, lastName: true, email: true },
      });
      if (leader) {
        people.set(leader.id, {
          id: leader.id,
          name: `${leader.firstName} ${leader.lastName}`.trim(),
          email: leader.email,
          kind: `Cell minister (${branch.name})`,
        });
      }
    }

    const provinceLeaderIds = provinces.map((row) => row.leaderUserId).filter(Boolean) as string[];
    if (provinceLeaderIds.length) {
      const provincialUsers = await this.prisma.user.findMany({
        where: { id: { in: provinceLeaderIds }, churchId, isActive: true },
        select: { id: true, firstName: true, lastName: true, email: true },
      });
      for (const leader of provincialUsers) {
        if (people.has(leader.id)) continue;
        people.set(leader.id, {
          id: leader.id,
          name: `${leader.firstName} ${leader.lastName}`.trim(),
          email: leader.email,
          kind: 'Provincial leader',
        });
      }
    }

    for (const unit of orgUnits) {
      if (!unit.leaderUserId || !unit.leader?.isActive || people.has(unit.leader.id)) continue;
      people.set(unit.leader.id, {
        id: unit.leader.id,
        name: `${unit.leader.firstName} ${unit.leader.lastName}`.trim(),
        email: unit.leader.email,
        kind: this.orgUnitKind(unit.levelKey),
      });
    }

    for (const row of deputies) {
      if (!row.user.isActive || people.has(row.user.id)) continue;
      const label = row.role === 'SECRETARY' ? 'Cell secretary' : 'Cell assistant';
      people.set(row.user.id, {
        id: row.user.id,
        name: `${row.user.firstName} ${row.user.lastName}`.trim(),
        email: row.user.email,
        kind: label,
      });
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

  private async assertHubPair(user: AuthUser, churchId: string, otherId: string): Promise<Map<string, WsfConnectPerson>> {
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (!this.shouldUseHubConnect(ctx)) {
      throw new ForbiddenException('This conversation stays within your WSF operations scope');
    }
    const people = await this.hubRecipientsMap(churchId, ctx);
    if (!people.has(otherId)) {
      throw new ForbiddenException('This person is not in your WSF Connect list');
    }
    if (!people.has(user.userId)) {
      const self = await this.prisma.user.findFirst({
        where: { id: user.userId, churchId, isActive: true },
        select: { id: true, firstName: true, lastName: true, email: true },
      });
      if (self) {
        people.set(self.id, {
          id: self.id,
          name: `${self.firstName} ${self.lastName}`.trim(),
          email: self.email,
          kind: 'You',
        });
      }
    }
    return people;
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
    const people = new Map<string, WsfConnectPerson>();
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
    if (ctx.role === 'districtLeader' && !ctx.isDeputy) return { show: true, canAssign: false };
    if (ctx.role === 'zonalLeader' && !ctx.isDeputy) return { show: true, canAssign: false };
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
    const ctx = await this.access.assertCanAccess(user, churchId);
    let people: Map<string, WsfConnectPerson>;
    if (this.shouldUseHubConnect(ctx)) {
      people = await this.hubRecipientsMap(churchId, ctx);
    } else {
      const branch = await this.requireCellBranch(user, churchId);
      people = await this.allowedIds(churchId, branch.id, branch.province?.leaderUserId ?? null);
    }
    return [...people.values()].filter((person) => person.id !== user.userId).sort((a, b) => a.name.localeCompare(b.name));
  }

  private async assertBranchPair(user: AuthUser, churchId: string, otherId: string, branchId: string) {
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

  private async assertConversationPair(
    user: AuthUser,
    churchId: string,
    subject: string,
    otherId: string,
  ): Promise<Map<string, WsfConnectPerson>> {
    const parsed = this.parseWsfSubject(subject, churchId);
    if (parsed.mode === 'hub') return this.assertHubPair(user, churchId, otherId);
    return this.assertBranchPair(user, churchId, otherId, parsed.branchId);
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
      if (!row.subject) continue;
      const otherId = row.participantAId === user.userId ? row.participantBId : row.participantAId;
      try {
        const people = await this.assertConversationPair(user, churchId, row.subject, otherId);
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
    if (recipientUserId === user.userId) {
      throw new BadRequestException('Choose someone else to message');
    }
    const ctx = await this.access.assertCanAccess(user, churchId);
    let subject: string;
    if (this.shouldUseHubConnect(ctx)) {
      subject = this.hubSubject(churchId);
      await this.assertHubPair(user, churchId, recipientUserId);
    } else {
      const branch = await this.requireCellBranch(user, churchId);
      subject = `wsf:${branch.id}`;
      await this.assertBranchPair(user, churchId, recipientUserId, branch.id);
    }
    const [participantAId, participantBId] = this.pair(user.userId, recipientUserId);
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
    const people = await this.assertConversationPair(user, churchId, conversation.subject, otherId);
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

  private async calendarForMonth(
    churchId: string,
    month: string,
    branchIds: string[],
  ) {
    const [year, monthIndex] = month.split('-').map(Number);
    const from = new Date(Date.UTC(year, monthIndex - 1, 1));
    const to = new Date(Date.UTC(year, monthIndex, 1));
    const [members, events] = await Promise.all([
      branchIds.length
        ? this.prisma.cellBranchMember.findMany({
            where: { churchId, branchId: { in: branchIds }, member: { deletedAt: null } },
            select: { member: { select: { firstName: true, lastName: true, dateOfBirth: true } } },
          })
        : Promise.resolve([]),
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

  async calendar(user: AuthUser, churchId: string, month: string) {
    if (!/^\d{4}-\d{2}$/.test(month)) throw new BadRequestException('Choose a month');
    const ctx = await this.access.assertCanAccess(user, churchId);
    if (this.shouldUseHubConnect(ctx)) {
      const branches = await this.prisma.cellBranch.findMany({
        where: cellBranchWhereForContext(churchId, ctx),
        select: { id: true },
      });
      return this.calendarForMonth(
        churchId,
        month,
        branches.map((row) => row.id),
      );
    }
    const branch = await this.requireCellBranch(user, churchId);
    return this.calendarForMonth(churchId, month, [branch.id]);
  }

  async invite(user: AuthUser, churchId: string) {
    const branch = await this.requireCellBranch(user, churchId);
    const row = await this.prisma.cellWsfInvite.findUnique({ where: { branchId: branch.id } });
    return { body: row?.body ?? '', scheduledAt: row?.scheduledAt?.toISOString() ?? null };
  }

  async sendInvite(user: AuthUser, churchId: string, input: { body: string; sendAt?: string }) {
    const branch = await this.requireCellBranch(user, churchId);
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
    await this.access.assertBranchAccess(user, churchId, branchId);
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
