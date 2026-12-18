import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.module';
import { AutomationEmailTemplatesService } from '../automation/automation-email-templates.service';
import { AuthService } from '../auth/auth.service';
import { EmailAdapter } from '../notifications/adapters/email.adapter';
import { SmsAdapter } from '../notifications/adapters/sms.adapter';
import { trySendWhatsApp } from '../notifications/try-send-whatsapp';
import {
  CHURCH_ASSIGNABLE_ROLES,
  type ChurchAssignableRole,
  CreateChurchStaffDto,
  CreatePastoralOfficerDto,
  UpdateChurchStaffDto,
} from './dto/church-staff.dto';
import { detachUserReferences } from '../../common/detach-user-references';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import { ChurchContactIdentityService } from '../../common/identity/church-contact-identity.service';
import type { Prisma } from '@prisma/client';

@Injectable()
export class ChurchStaffService {
  private readonly logger = new Logger(ChurchStaffService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailTemplates: AutomationEmailTemplatesService,
    private readonly email: EmailAdapter,
    private readonly auth: AuthService,
    private readonly sms: SmsAdapter,
    private readonly securityAudit: SecurityAuditService,
    private readonly contactIdentity: ChurchContactIdentityService,
  ) {}

  private async roleIds(names: string[]) {
    const roles = await this.prisma.role.findMany({
      where: { name: { in: names } },
    });
    if (roles.length !== names.length) {
      const found = new Set(roles.map((r) => r.name));
      const missing = names.filter((n) => !found.has(n));
      throw new BadRequestException(`Unknown roles: ${missing.join(', ')}`);
    }
    return roles;
  }

  async list(churchId: string) {
    await this.healMultiUnitLeadership(churchId);

    const users = await this.prisma.user.findMany({
      where: {
        churchId,
        roles: {
          some: { role: { name: { in: [...CHURCH_ASSIGNABLE_ROLES] } } },
        },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        roles: { include: { role: { select: { name: true, description: true } } } },
        member: {
          select: {
            id: true,
            status: true,
            serviceUnitLeaderships: {
              where: { isUnitAdmin: true, serviceUnit: { isActive: true } },
              select: {
                serviceUnitId: true,
                serviceUnit: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });

    const authorIds = users.map((u) => u.id);
    const noteCounts =
      authorIds.length > 0
        ? await this.prisma.pastoralNote.groupBy({
            by: ['authorId'],
            where: { churchId, authorId: { in: authorIds } },
            _count: { _all: true },
          })
        : [];
    const pastoralNotesByAuthor = new Map(
      noteCounts.map((row) => [row.authorId, row._count._all]),
    );

    return users.map((u) =>
      this.toStaffDto(u, {
        pastoralNoteCount: pastoralNotesByAuthor.get(u.id) ?? 0,
      }),
    );
  }

  /**
   * Enforce one active unit-admin leadership per member. Keeps the earliest
   * assignment and removes extras (heals legacy multi-unit data).
   */
  async healMultiUnitLeadership(churchId: string) {
    const rows = await this.prisma.serviceUnitLeader.findMany({
      where: {
        isUnitAdmin: true,
        serviceUnit: { churchId, isActive: true },
      },
      select: { id: true, memberId: true, assignedAt: true },
      orderBy: { assignedAt: 'asc' },
    });

    const keepByMember = new Map<string, string>();
    const toRemove: string[] = [];
    for (const row of rows) {
      const kept = keepByMember.get(row.memberId);
      if (!kept) {
        keepByMember.set(row.memberId, row.id);
      } else {
        toRemove.push(row.id);
      }
    }
    if (toRemove.length) {
      await this.prisma.serviceUnitLeader.deleteMany({
        where: { id: { in: toRemove } },
      });
      this.logger.log(
        `Healed ${toRemove.length} extra unit-admin row(s) for church ${churchId}`,
      );
    }
  }

  async create(churchId: string, actorUserId: string, dto: CreateChurchStaffDto) {
    await this.assertCanCreate(actorUserId, churchId, dto.roles);
    if (dto.roles.includes('WSF_ADMIN')) {
      await this.assertWsfSecretarySlotAvailable(churchId);
    }
    this.assertUnitLeaderAssignment(dto.roles, dto.serviceUnitIds, true);

    await this.contactIdentity.assertUnique(churchId, {
      emails: [dto.email],
      phones: [dto.phone],
    });

    const plainPassword =
      dto.password?.trim() || randomBytes(24).toString('base64url');
    const passwordHash = await bcrypt.hash(plainPassword, 12);
    const roles = await this.roleIds(dto.roles);

    const user = await this.prisma.user.create({
      data: {
        churchId,
        email: dto.email.toLowerCase().trim(),
        passwordHash,
        firstName: dto.firstName.trim(),
        lastName: dto.lastName.trim(),
        phone: dto.phone?.trim(),
        mustChangePassword: true,
        roles: { create: roles.map((r) => ({ roleId: r.id })) },
      },
      include: {
        roles: { include: { role: true } },
      },
    });

    const member = await this.ensureMemberProfile(
      churchId,
      user.id,
      user.email,
      user.firstName,
      user.lastName,
    );

    if (dto.serviceUnitIds !== undefined) {
      await this.syncUnitAdminLeadership(churchId, member.id, dto.serviceUnitIds);
    } else if (this.isUnitOnlyLeader(dto.roles)) {
      throw new BadRequestException('Assign a service unit for a unit leader');
    }

    let setPasswordUrl = '';
    try {
      setPasswordUrl = await this.auth.createPasswordSetupLink(user.id);
    } catch (err) {
      this.logger.warn(
        `Password setup link failed for ${user.email}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    await this.contactIdentity.syncUserPhone(user.id, user.phone);

    await this.sendStaffWelcomeEmail(churchId, {
      email: user.email,
      phone: user.phone,
      firstName: user.firstName,
      lastName: user.lastName,
      setPasswordUrl,
      roles: dto.roles,
    });

    await this.securityAudit.append({
      churchId,
      actorId: actorUserId,
      action: 'STAFF_ACCOUNT_CREATED',
      targetType: 'User',
      targetId: user.id,
      metadata: { roles: dto.roles },
    });

    return this.findOne(churchId, user.id);
  }

  /** Grant WSF Secretary (WSF_ADMIN) to an existing church user from the directory. */
  async assignWsfSecretary(churchId: string, actorUserId: string, userId: string) {
    if (userId === actorUserId) {
      throw new BadRequestException('Use church staff settings to change your own roles');
    }
    const user = await this.prisma.user.findFirst({
      where: { id: userId, churchId, isActive: true },
      include: { roles: { include: { role: true } } },
    });
    if (!user) throw new NotFoundException('User not found in this church');
    const current = user.roles.map((r) => r.role.name);
    this.assertStaffRoleGrantTarget(current);
    if (current.includes('WSF_ADMIN')) {
      throw new ConflictException('This person is already a WSF Secretary');
    }
    if (current.includes('WSF_LEAD_PASTOR')) {
      throw new BadRequestException('WSF Lead Pastor already has full command centre access');
    }
    await this.assertWsfSecretarySlotAvailable(churchId, userId);
    await this.assertCanCreate(actorUserId, churchId, ['WSF_ADMIN']);
    const merged = [...new Set([...current, 'WSF_ADMIN'])] as ChurchAssignableRole[];
    await this.assertCanModify(actorUserId, churchId, user, merged);
    const updated = await this.update(churchId, userId, actorUserId, { roles: merged });
    await this.securityAudit.append({
      churchId,
      actorId: actorUserId,
      action: 'STAFF_WSF_SECRETARY_ASSIGNED',
      targetType: 'User',
      targetId: userId,
    });
    return updated;
  }

  /** Church Officers page — admin-only; pastor or assistant pastor role only. */
  async createPastoralOfficer(
    churchId: string,
    actorUserId: string,
    dto: CreatePastoralOfficerDto,
  ) {
    await this.assertChurchAdmin(actorUserId, churchId);
    if (dto.role === 'PASTOR') {
      throw new BadRequestException(
        'Lead pastor accounts are created at tenant setup. Add an assistant pastor here, or use Staff for other roles.',
      );
    }
    return this.create(churchId, actorUserId, {
      email: dto.email,
      password: dto.password,
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone,
      roles: [dto.role],
    });
  }

  private async sendStaffWelcomeEmail(
    churchId: string,
    data: {
      email: string;
      phone?: string | null;
      firstName: string;
      lastName: string;
      setPasswordUrl: string;
      roles: string[];
    },
  ) {
    try {
      const church = await this.prisma.church.findUnique({
        where: { id: churchId },
        select: { name: true },
      });
      const roleLabel = data.roles.join(', ');
      const rendered = await this.emailTemplates.render(churchId, 'STAFF_WELCOME', {
        churchName: church?.name ?? 'Your church',
        firstName: data.firstName,
        lastName: data.lastName,
        fullName: `${data.firstName} ${data.lastName}`.trim(),
        email: data.email,
        setPasswordUrl:
          data.setPasswordUrl ||
          'Contact your church admin to set your password.',
        // Legacy templates may still reference this — never put a real password here.
        temporaryPassword: '(use the set-password link)',
        roleLabel,
      });
      const plain = rendered.bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      await this.email.send({
        to: data.email,
        subject: rendered.subject,
        body: plain,
        html: rendered.bodyHtml,
        churchId,
        purpose: 'onboarding',
      });
      // Never put set-password bearer URLs on WhatsApp (phone may be unverified/stale).
      const waBody = data.setPasswordUrl
        ? `${rendered.subject}\n\nHi ${data.firstName}, your ChurchHub account is ready. Check your email for a one-time set-password link (expires in 45 minutes).`
        : `${rendered.subject}\n\nHi ${data.firstName}, your ChurchHub account is ready. Sign in with the password you already set.`;
      await trySendWhatsApp(this.sms, this.logger, {
        to: data.phone,
        body: waBody,
        churchId,
        label: 'Staff welcome',
      });
    } catch (err) {
      this.logger.warn(
        `Staff welcome email failed for ${data.email}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async findOne(churchId: string, id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, churchId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        roles: { include: { role: { select: { name: true, description: true } } } },
        member: {
          select: {
            id: true,
            status: true,
            serviceUnitLeaderships: {
              where: { isUnitAdmin: true },
              select: {
                serviceUnitId: true,
                serviceUnit: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });
    if (!user) throw new NotFoundException('Staff user not found');
    return this.toStaffDto(user);
  }

  async update(
    churchId: string,
    id: string,
    actorUserId: string,
    dto: UpdateChurchStaffDto,
  ) {
    const user = await this.prisma.user.findFirst({
      where: { id, churchId },
      include: {
        roles: { include: { role: true } },
        member: { select: { id: true } },
      },
    });
    if (!user) throw new NotFoundException('Staff user not found');

    if (dto.roles?.length) {
      this.assertStaffRoleGrantTarget(user.roles.map((r) => r.role.name));
    }

    await this.assertCanModify(actorUserId, churchId, user, dto.roles);

    const nextRoles = dto.roles ?? user.roles.map((r) => r.role.name);
    if (dto.serviceUnitIds !== undefined) {
      this.assertUnitLeaderAssignment(nextRoles, dto.serviceUnitIds, false);
    } else if (dto.roles && this.isUnitOnlyLeader(dto.roles)) {
      const existingAdminCount = user.member
        ? await this.prisma.serviceUnitLeader.count({
            where: {
              memberId: user.member.id,
              isUnitAdmin: true,
              serviceUnit: { churchId },
            },
          })
        : 0;
      if (existingAdminCount === 0) {
        throw new BadRequestException(
          'Assign at least one service unit for a unit leader',
        );
      }
    }

    const nextEmail = dto.email ? dto.email.toLowerCase().trim() : user.email;
    const nextPhone = dto.phone !== undefined ? dto.phone?.trim() || null : user.phone;
    if (
      (dto.email && dto.email.toLowerCase() !== user.email) ||
      (dto.phone !== undefined && nextPhone !== user.phone)
    ) {
      await this.contactIdentity.assertUnique(churchId, {
        emails: [nextEmail],
        phones: [nextPhone],
        excludeUserId: id,
        excludeMemberId: user.member?.id,
      });
    }

    const data: {
      email?: string;
      firstName?: string;
      lastName?: string;
      phone?: string | null;
      isActive?: boolean;
      passwordHash?: string;
      mustChangePassword?: boolean;
    } = {};

    if (dto.email) data.email = dto.email.toLowerCase().trim();
    if (dto.firstName) data.firstName = dto.firstName.trim();
    if (dto.lastName) data.lastName = dto.lastName.trim();
    if (dto.phone !== undefined) data.phone = dto.phone?.trim() || null;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.password) {
      data.passwordHash = await bcrypt.hash(dto.password, 12);
      data.mustChangePassword = false;
    }

    await this.prisma.user.update({ where: { id }, data });
    if (dto.phone !== undefined) {
      await this.contactIdentity.syncUserPhone(id, data.phone ?? null);
    }

    if (dto.roles?.length) {
      const roles = await this.roleIds(dto.roles);
      await this.prisma.userRole.deleteMany({ where: { userId: id } });
      await this.prisma.userRole.createMany({
        data: roles.map((r) => ({ userId: id, roleId: r.id })),
      });
    }

    const shouldRevokeSessions =
      Boolean(dto.password) ||
      dto.isActive === false ||
      Boolean(dto.roles?.length);
    if (shouldRevokeSessions) {
      await this.auth.revokeRefreshTokensForUser(id);
      if (dto.password) {
        await this.securityAudit.append({
          churchId,
          actorId: actorUserId,
          action: 'STAFF_PASSWORD_CHANGED',
          targetType: 'User',
          targetId: id,
        });
      }
      if (dto.isActive === false) {
        await this.securityAudit.append({
          churchId,
          actorId: actorUserId,
          action: 'STAFF_DEACTIVATED',
          targetType: 'User',
          targetId: id,
        });
      }
      if (dto.roles?.length) {
        await this.securityAudit.append({
          churchId,
          actorId: actorUserId,
          action: 'STAFF_ROLE_CHANGED',
          targetType: 'User',
          targetId: id,
          metadata: { roles: dto.roles },
        });
      }
    }

    if (dto.firstName || dto.lastName || dto.email) {
      await this.prisma.member.updateMany({
        where: { userId: id },
        data: {
          ...(dto.firstName ? { firstName: dto.firstName.trim() } : {}),
          ...(dto.lastName ? { lastName: dto.lastName.trim() } : {}),
          ...(dto.email ? { email: dto.email.toLowerCase().trim() } : {}),
        },
      });
    }

    const member =
      user.member ??
      (await this.ensureMemberProfile(
        churchId,
        id,
        dto.email?.toLowerCase().trim() ?? user.email,
        dto.firstName?.trim() ?? user.firstName,
        dto.lastName?.trim() ?? user.lastName,
      ));

    if (dto.serviceUnitIds !== undefined) {
      await this.syncUnitAdminLeadership(churchId, member.id, dto.serviceUnitIds);
    } else if (
      dto.roles &&
      !dto.roles.includes('LEADER') &&
      !dto.roles.includes('ADMIN') &&
      !dto.roles.includes('PASTOR') &&
      !dto.roles.includes('ASSISTANT_PASTOR')
    ) {
      // No leadership-capable roles left — clear unit-admin leadership.
      await this.syncUnitAdminLeadership(churchId, member.id, []);
    }

    return this.findOne(churchId, id);
  }

  async remove(churchId: string, id: string, actorUserId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, churchId },
      include: { roles: { include: { role: true } } },
    });
    if (!user) throw new NotFoundException('Staff user not found');

    if (id === actorUserId) {
      throw new BadRequestException('You cannot delete your own account');
    }

    await this.assertCanModify(actorUserId, churchId, user);

    const roleNames = user.roles.map((r) => r.role.name);
    if (roleNames.includes('PLATFORM_ADMIN')) {
      throw new ForbiddenException('Cannot delete a platform admin account');
    }

    if (roleNames.includes('PASTOR')) {
      throw new BadRequestException(
        'The church pastor account cannot be deleted here. Deactivate the account or transfer pastoral leadership first.',
      );
    }

    if (roleNames.includes('ADMIN')) {
      const activeAdmins = await this.prisma.user.count({
        where: {
          churchId,
          isActive: true,
          id: { not: id },
          roles: { some: { role: { name: 'ADMIN' } } },
        },
      });
      if (activeAdmins === 0) {
        throw new BadRequestException(
          'Cannot delete the last active church admin. Assign another admin first or deactivate this account instead.',
        );
      }
    }

    const pastoralAuthored = await this.prisma.pastoralNote.count({
      where: { churchId, authorId: id },
    });
    if (pastoralAuthored > 0) {
      throw new BadRequestException(
        'This account authored confidential pastoral notes. Deactivate the account instead of deleting it, or use an approved GDPR erasure workflow.',
      );
    }

    await this.auth.revokeRefreshTokensForUser(id);

    let provinceReassignments: Array<{
      provinceId: string;
      previousLeaderUserId: string;
      newLeaderUserId: string;
    }> = [];
    await this.prisma.$transaction(async (tx) => {
      provinceReassignments = await this.reassignCellProvincesFromDeletedUser(
        tx as unknown as Prisma.TransactionClient,
        churchId,
        id,
        actorUserId,
      );
      await detachUserReferences(tx as never, [id], { churchId });
      await tx.user.delete({ where: { id } });
    });

    await this.securityAudit.append({
      churchId,
      actorId: actorUserId,
      action: 'STAFF_DEACTIVATED',
      targetType: 'User',
      targetId: id,
      metadata: {
        reason: 'staff_account_deleted',
        provinceLeaderReassignments: provinceReassignments,
      },
    });

    return { success: true, deleted: true };
  }

  /** Lead PASTOR+ADMIN dual role is platform provisioning only — block privilege cloning via church APIs. */
  private assertStaffRoleGrantTarget(roleNames: string[]) {
    if (roleNames.includes('PLATFORM_ADMIN')) {
      throw new ForbiddenException('Cannot grant church staff roles to a platform admin account');
    }
  }

  private assertNoChurchGrantedPastorAdminBundle(roles: string[]) {
    if (roles.includes('PASTOR') && roles.includes('ADMIN')) {
      throw new BadRequestException(
        'Lead pastor with church administrator access is provisioned at tenant setup only. Create an assistant pastor or a separate administrator.',
      );
    }
  }

  /** At most one active WSF_ADMIN (WSF Secretary) per church. */
  private async assertWsfSecretarySlotAvailable(churchId: string, exceptUserId?: string) {
    const existing = await this.prisma.user.findFirst({
      where: {
        churchId,
        isActive: true,
        ...(exceptUserId ? { id: { not: exceptUserId } } : {}),
        roles: { some: { role: { name: 'WSF_ADMIN' } } },
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        'This church already has a WSF Secretary. Only one WSF Secretary / Admin is allowed.',
      );
    }
  }

  private async assertCanCreate(
    actorUserId: string,
    churchId: string,
    roles: string[],
  ) {
    this.assertNoChurchGrantedPastorAdminBundle(roles);
    const actor = await this.prisma.user.findFirst({
      where: { id: actorUserId, churchId },
      include: { roles: { include: { role: true } } },
    });
    if (!actor) throw new ForbiddenException('Not allowed');

    const actorNames = actor.roles.map((r) => r.role.name);
    if (actorNames.includes('ADMIN')) return;

    if (
      actorNames.includes('WSF_ADMIN') &&
      !actorNames.includes('PASTOR') &&
      roles.length === 1 &&
      roles[0] === 'WSF_PROVINCIAL_MINISTER'
    ) {
      return;
    }

    if (!actorNames.includes('PASTOR')) {
      throw new ForbiddenException('Only pastors and church admins may add staff');
    }

    if (
      roles.includes('ADMIN') ||
      roles.includes('PASTOR') ||
      roles.includes('ASSISTANT_PASTOR')
    ) {
      throw new ForbiddenException(
        'Pastors cannot create admin or pastoral officer accounts — ask a church admin',
      );
    }
  }

  private async assertChurchAdmin(actorUserId: string, churchId: string) {
    const actor = await this.prisma.user.findFirst({
      where: { id: actorUserId, churchId, isActive: true },
      include: { roles: { include: { role: true } } },
    });
    if (!actor?.roles.some((r) => r.role.name === 'ADMIN')) {
      throw new ForbiddenException('Only church admins may perform this action');
    }
  }

  /** Pastors may manage ADMIN/LEADER/MEMBER/DRIVER; church ADMIN may manage anyone except PLATFORM_ADMIN. */
  private async assertCanModify(
    actorUserId: string,
    churchId: string,
    target: { id: string; roles: { role: { name: string } }[] },
    newRoles?: string[],
  ) {
    const actor = await this.prisma.user.findFirst({
      where: { id: actorUserId, churchId },
      include: { roles: { include: { role: true } } },
    });
    if (!actor) throw new ForbiddenException('Not allowed');

    const actorNames = actor.roles.map((r) => r.role.name);
    const targetNames = target.roles.map((r) => r.role.name);
    const effectiveRoles = newRoles ?? targetNames;
    this.assertNoChurchGrantedPastorAdminBundle(effectiveRoles);

    if (actorNames.includes('ADMIN')) return;

    if (!actorNames.includes('PASTOR')) {
      throw new ForbiddenException('Only pastors and church admins may manage staff');
    }

    if (targetNames.includes('ADMIN')) {
      throw new ForbiddenException('Pastors cannot modify church admin accounts');
    }

    if (targetNames.includes('PASTOR') && target.id !== actorUserId) {
      throw new ForbiddenException('Pastors cannot modify other pastor accounts');
    }

    if (newRoles?.includes('PASTOR') && target.id !== actorUserId) {
      throw new ForbiddenException('Pastors cannot assign the pastor role to others');
    }

    if (newRoles?.includes('ASSISTANT_PASTOR')) {
      throw new ForbiddenException('Pastors cannot assign assistant pastor — ask a church admin');
    }

    if (targetNames.includes('ASSISTANT_PASTOR') && target.id !== actorUserId) {
      throw new ForbiddenException('Pastors cannot modify assistant pastor accounts');
    }

    if (newRoles?.includes('ADMIN')) {
      throw new ForbiddenException('Pastors cannot assign the admin role');
    }
  }

  private async ensureMemberProfile(
    churchId: string,
    userId: string,
    email: string,
    firstName: string,
    lastName: string,
  ) {
    const existing = await this.prisma.member.findFirst({
      where: { userId, churchId, deletedAt: null },
    });
    if (existing) return existing;

    await this.contactIdentity.assertUnique(churchId, {
      emails: [email],
      excludeUserId: userId,
    });

    const member = await this.prisma.member.create({
      data: {
        churchId,
        userId,
        email,
        firstName,
        lastName,
        status: 'ACTIVE_MEMBER',
        roles: ['ADULT'],
        gamification: { create: {} },
      },
    });
    await this.contactIdentity.syncMemberPhones(member.id);
    return member;
  }

  private isUnitOnlyLeader(roles: string[]): boolean {
    return (
      roles.includes('LEADER') &&
      !roles.includes('ADMIN') &&
      !roles.includes('PASTOR')
    );
  }

  private assertUnitLeaderAssignment(
    roles: string[],
    serviceUnitIds: string[] | undefined,
    requireOnCreate: boolean,
  ) {
    if (serviceUnitIds !== undefined && serviceUnitIds.length > 1) {
      throw new BadRequestException(
        'A staff member can lead only one service unit',
      );
    }
    if (!this.isUnitOnlyLeader(roles)) return;
    if (requireOnCreate && (!serviceUnitIds || serviceUnitIds.length === 0)) {
      throw new BadRequestException('Assign a service unit for a unit leader');
    }
    if (serviceUnitIds !== undefined && serviceUnitIds.length === 0) {
      throw new BadRequestException('Assign a service unit for a unit leader');
    }
  }

  /**
   * Replace unit-admin leadership for a member with exactly `serviceUnitIds`
   * (at most one unit; must belong to this church). Also ensures ServiceUnitMember rows.
   */
  async syncUnitAdminLeadership(
    churchId: string,
    memberId: string,
    serviceUnitIds: string[],
  ) {
    const uniqueIds = [...new Set(serviceUnitIds)];
    if (uniqueIds.length > 1) {
      throw new BadRequestException(
        'A staff member can lead only one service unit',
      );
    }
    if (uniqueIds.length) {
      const units = await this.prisma.serviceUnit.findMany({
        where: { churchId, id: { in: uniqueIds } },
        select: { id: true },
      });
      if (units.length !== uniqueIds.length) {
        throw new BadRequestException(
          'One or more service units are invalid for this church',
        );
      }
    }

    const existing = await this.prisma.serviceUnitLeader.findMany({
      where: {
        memberId,
        serviceUnit: { churchId },
        isUnitAdmin: true,
      },
      select: { id: true, serviceUnitId: true },
    });

    const want = new Set(uniqueIds);
    const toRemove = existing.filter((e) => !want.has(e.serviceUnitId));
    if (toRemove.length) {
      await this.prisma.serviceUnitLeader.deleteMany({
        where: { id: { in: toRemove.map((r) => r.id) } },
      });
    }

    for (const serviceUnitId of uniqueIds) {
      await this.prisma.serviceUnitMember.upsert({
        where: {
          serviceUnitId_memberId: { serviceUnitId, memberId },
        },
        create: { serviceUnitId, memberId },
        update: {},
      });
      await this.prisma.serviceUnitLeader.upsert({
        where: {
          serviceUnitId_memberId: { serviceUnitId, memberId },
        },
        create: {
          serviceUnitId,
          memberId,
          role: 'UNIT ADMIN',
          isModerator: true,
          isUnitAdmin: true,
        },
        update: {
          role: 'UNIT ADMIN',
          isModerator: true,
          isUnitAdmin: true,
        },
      });
    }

    if (uniqueIds.length) {
      const member = await this.prisma.member.findFirst({
        where: { id: memberId, churchId },
        select: { roles: true },
      });
      if (member && !member.roles.includes('LEADER')) {
        await this.prisma.member.updateMany({
          where: { id: memberId, churchId },
          data: { roles: [...member.roles, 'LEADER'] },
        });
      }
    }
  }

  private async findProvincialLeaderReplacement(
    tx: Prisma.TransactionClient,
    churchId: string,
    excludeUserId: string,
    preferUserId: string,
  ): Promise<string | null> {
    const existingLeaders = await tx.cellProvince.findMany({
      where: { churchId },
      select: { leaderUserId: true },
    });
    const leaderSet = new Set(existingLeaders.map((p) => p.leaderUserId));
    if (preferUserId !== excludeUserId && !leaderSet.has(preferUserId)) {
      const preferred = await tx.user.findFirst({
        where: { id: preferUserId, churchId, isActive: true },
        select: { id: true },
      });
      if (preferred) return preferred.id;
    }
    const candidates = await tx.user.findMany({
      where: {
        churchId,
        isActive: true,
        id: { not: excludeUserId },
        roles: {
          some: {
            role: { name: { in: ['ADMIN', 'PASTOR', 'ASSISTANT_PASTOR', 'PROVINCIAL_LEADER'] } },
          },
        },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    for (const c of candidates) {
      if (!leaderSet.has(c.id)) return c.id;
    }
    return null;
  }

  private async reassignCellProvincesFromDeletedUser(
    tx: Prisma.TransactionClient,
    churchId: string,
    deletedUserId: string,
    actorUserId: string,
  ): Promise<
    Array<{ provinceId: string; previousLeaderUserId: string; newLeaderUserId: string }>
  > {
    const provinces = await tx.cellProvince.findMany({
      where: { churchId, leaderUserId: deletedUserId },
      select: { id: true, name: true },
    });
    const reassignments: Array<{
      provinceId: string;
      previousLeaderUserId: string;
      newLeaderUserId: string;
    }> = [];
    for (const province of provinces) {
      const replacement = await this.findProvincialLeaderReplacement(
        tx,
        churchId,
        deletedUserId,
        actorUserId,
      );
      if (!replacement) {
        throw new BadRequestException(
          `Cannot delete this account: province “${province.name}” needs another provincial leader assigned in Ministry/Cells first.`,
        );
      }
      await tx.cellProvince.update({
        where: { id: province.id, churchId },
        data: { leaderUserId: replacement },
      });
      reassignments.push({
        provinceId: province.id,
        previousLeaderUserId: deletedUserId,
        newLeaderUserId: replacement,
      });
    }
    return reassignments;
  }

  private toStaffDto(
    user: {
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      phone: string | null;
      isActive: boolean;
      lastLoginAt: Date | null;
      createdAt: Date;
      roles: { role: { name: string; description: string | null } }[];
      member: {
        id: string;
        status: string;
        serviceUnitLeaderships?: {
          serviceUnitId: string;
          serviceUnit: { id: string; name: string };
        }[];
      } | null;
    },
    opts?: { pastoralNoteCount?: number },
  ) {
    const led = user.member?.serviceUnitLeaderships ?? [];
    const pastoralNoteCount = opts?.pastoralNoteCount ?? 0;
    const hardDeleteBlockedReason =
      pastoralNoteCount > 0
        ? 'This account authored confidential pastoral notes. Deactivate instead of permanently deleting.'
        : null;
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      isActive: user.isActive,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      roles: user.roles.map((r) => ({
        name: r.role.name,
        description: r.role.description,
      })),
      memberId: user.member?.id ?? null,
      memberStatus: user.member?.status ?? null,
      serviceUnitIds: led.map((l) => l.serviceUnitId),
      ledServiceUnits: led.map((l) => ({
        id: l.serviceUnit.id,
        name: l.serviceUnit.name,
      })),
      pastoralNoteCount,
      hardDeleteAllowed: pastoralNoteCount === 0,
      hardDeleteBlockedReason,
    };
  }
}
