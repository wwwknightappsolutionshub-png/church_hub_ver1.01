import { randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { CONTACT_IDENTITY_EXISTS_MESSAGE } from '@church-hub/shared-types';
import type { PrismaService } from '../../prisma/prisma.service';
import { assertChurchContactUnique } from '../../common/identity/church-contact-identity.util';

export const CELL_MINISTER_ROLE_NAME = 'CELL_MINISTER';

export async function ensureCellMinisterRole(prisma: PrismaService) {
  return prisma.role.upsert({
    where: { name: CELL_MINISTER_ROLE_NAME },
    update: {},
    create: {
      name: CELL_MINISTER_ROLE_NAME,
      description: 'Cell minister or assistant — WSF cell workspace',
      permissions: {
        create: [{ resource: 'ministry-cells', action: 'branch-workspace' }],
      },
    },
  });
}

export async function grantCellMinisterRole(prisma: PrismaService, userId: string) {
  const role = await ensureCellMinisterRole(prisma);
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId, roleId: role.id } },
    update: {},
    create: { userId, roleId: role.id },
  });
}

/** Revoke CELL_MINISTER when user is no longer a branch leader or branch deputy. */
export async function syncCellMinisterRoleForUser(
  prisma: PrismaService,
  churchId: string,
  userId: string,
) {
  const stillLeader = await prisma.cellBranch.findFirst({
    where: { churchId, leaderUserId: userId },
    select: { id: true },
  });
  const stillDeputy = await prisma.cellLeadershipDeputy.findFirst({
    where: { churchId, userId, scope: 'BRANCH' },
    select: { id: true },
  });
  const role = await prisma.role.findUnique({ where: { name: CELL_MINISTER_ROLE_NAME } });
  if (!role) return;
  if (stillLeader || stillDeputy) {
    await grantCellMinisterRole(prisma, userId);
    return;
  }
  await prisma.userRole.deleteMany({
    where: { userId, roleId: role.id },
  });
}

export async function revokeRefreshTokensForUser(prisma: PrismaService, userId: string) {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/** Link member to login user (create if needed). Does not grant CELL_MINISTER. */
export async function resolveUserIdForCellMinisterMember(
  prisma: PrismaService,
  churchId: string,
  memberId: string,
): Promise<{ userId: string; createdUser: boolean; needsWelcome: boolean }> {
  const member = await prisma.member.findFirst({
    where: { id: memberId, churchId },
    select: {
      id: true,
      userId: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
    },
  });
  if (!member) throw new NotFoundException('Member not found');
  const email = member.email?.trim().toLowerCase();
  if (!email) {
    throw new ConflictException(
      'Email is required on the member profile to assign a cell minister login',
    );
  }

  let userId = member.userId ?? undefined;
  let createdUser = false;
  let needsWelcome = false;

  if (!userId) {
    const existingUser = await prisma.user.findFirst({
      where: { email, churchId },
      select: {
        id: true,
        mustChangePassword: true,
        lastLoginAt: true,
        member: { select: { id: true } },
      },
    });
    if (existingUser) {
      if (existingUser.member && existingUser.member.id !== member.id) {
        throw new ConflictException(CONTACT_IDENTITY_EXISTS_MESSAGE);
      }
      userId = existingUser.id;
      if (!existingUser.member) {
        await prisma.member.update({ where: { id: member.id }, data: { userId } });
      }
      needsWelcome = existingUser.mustChangePassword || existingUser.lastLoginAt == null;
    } else {
      const memberRole = await prisma.role.upsert({
        where: { name: 'MEMBER' },
        update: {},
        create: { name: 'MEMBER', description: 'Church member' },
      });
      await assertChurchContactUnique(prisma, churchId, {
        emails: [email],
        phones: [member.phone],
        excludeMemberId: member.id,
      });
      const passwordHash = await bcrypt.hash(randomBytes(24).toString('base64url'), 12);
      const user = await prisma.user.create({
        data: {
          churchId,
          email,
          passwordHash,
          firstName: member.firstName,
          lastName: member.lastName,
          phone: member.phone ?? undefined,
          mustChangePassword: true,
          roles: { create: [{ roleId: memberRole.id }] },
        },
        select: { id: true },
      });
      userId = user.id;
      await prisma.member.update({ where: { id: member.id }, data: { userId } });
      createdUser = true;
      needsWelcome = true;
    }
  } else {
    const user = await prisma.user.findFirst({
      where: { id: userId, churchId },
      select: { mustChangePassword: true, lastLoginAt: true },
    });
    needsWelcome = !!user && (user.mustChangePassword || user.lastLoginAt == null);
  }

  return { userId, createdUser, needsWelcome };
}

/**
 * Org/cell leader forms may send a congregant member id when no login exists yet.
 * Resolves to an active church user id, provisioning a linked login when needed.
 */
export async function resolveChurchLeaderUserId(
  prisma: PrismaService,
  churchId: string,
  userOrMemberId: string,
): Promise<string> {
  const trimmed = userOrMemberId.trim();
  if (!trimmed) {
    throw new BadRequestException('Leader user not found');
  }

  const asUser = await prisma.user.findFirst({
    where: { id: trimmed, churchId, isActive: true },
    select: { id: true },
  });
  if (asUser) return asUser.id;

  const asMember = await prisma.member.findFirst({
    where: { id: trimmed, churchId, deletedAt: null },
    select: { id: true },
  });
  if (asMember) {
    const { userId } = await resolveUserIdForCellMinisterMember(prisma, churchId, asMember.id);
    return userId;
  }

  // Reject cross-tenant user/member ids (must not resolve a user outside this church).
  const foreignUser = await prisma.user.findFirst({
    where: { id: trimmed, isActive: true, NOT: { churchId } },
    select: { id: true },
  });
  if (foreignUser) {
    throw new BadRequestException('Leader user not found');
  }

  throw new BadRequestException('Leader user not found');
}