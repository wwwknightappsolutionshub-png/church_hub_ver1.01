import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { isReleasedUserEmail } from '../released-identity.util';
import {
  CONTACT_IDENTITY_EXISTS_MESSAGE,
  optionalEmailSchema,
  optionalFlexiblePhoneSchema,
} from '@church-hub/shared-types';
import type { PrismaService } from '../../prisma/prisma.service';

/** Tenant-extended Prisma client (not plain PrismaClient). */
export type ContactIdentityPrisma = PrismaService;

export type ChurchContactConflict = {
  field: 'email' | 'phone';
  value: string;
  kind: 'member' | 'user';
  id: string;
  displayName: string;
};

/** Cap query breadth on pre-check endpoints to limit enumeration / DB load. */
export const MAX_CONTACT_IDENTITY_CHECK_EMAILS = 4;

/** Bounded scan when stored phone formats do not match normalized input exactly. */
const MEMBER_PHONE_CONFLICT_SCAN_CAP = 500;

export async function assertContactIdentityExcludeAllowed(
  prisma: Pick<PrismaService, 'user' | 'member'>,
  churchId: string,
  actorUserId: string,
  canManageMembers: boolean,
  opts: { excludeMemberId?: string; excludeUserId?: string },
): Promise<void> {
  if (!opts.excludeMemberId && !opts.excludeUserId) return;

  if (opts.excludeUserId) {
    if (opts.excludeUserId !== actorUserId && !canManageMembers) {
      throw new ForbiddenException('Not allowed to scope contact check to another user');
    }
    const user = await prisma.user.findFirst({
      where: { id: opts.excludeUserId, churchId },
      select: { id: true },
    });
    if (!user) throw new BadRequestException('Invalid exclude user');
  }

  if (opts.excludeMemberId) {
    const member = await prisma.member.findFirst({
      where: { id: opts.excludeMemberId, churchId, deletedAt: null },
      select: { id: true, userId: true },
    });
    if (!member) throw new BadRequestException('Invalid exclude member');
    if (!canManageMembers && member.userId !== actorUserId) {
      throw new ForbiddenException('Not allowed to scope contact check to another member');
    }
  }
}

export function normalizeChurchContactEmail(
  raw?: string | null,
): string | undefined {
  if (raw == null || !String(raw).trim()) return undefined;
  const parsed = optionalEmailSchema.safeParse(String(raw).trim());
  if (!parsed.success || !parsed.data) return undefined;
  return parsed.data.toLowerCase();
}

export function normalizeChurchContactPhone(
  raw?: string | null,
): string | undefined {
  if (raw == null || !String(raw).trim()) return undefined;
  const parsed = optionalFlexiblePhoneSchema.safeParse(String(raw).trim());
  return parsed.success ? parsed.data : undefined;
}

export function collectNormalizedPhones(
  values: Array<string | null | undefined>,
): string[] {
  const set = new Set<string>();
  for (const v of values) {
    const n = normalizeChurchContactPhone(v);
    if (n) set.add(n);
  }
  return [...set];
}

function memberPhoneFields(m: {
  phone: string | null;
  cellPhone: string | null;
  homePhone: string | null;
  workPhone: string | null;
}): string[] {
  return collectNormalizedPhones([m.phone, m.cellPhone, m.homePhone, m.workPhone]);
}

function displayName(firstName: string, lastName: string) {
  return `${firstName} ${lastName}`.trim() || 'Someone';
}

export async function findChurchContactConflicts(
  prisma: ContactIdentityPrisma,
  churchId: string,
  input: {
    emails?: Array<string | null | undefined>;
    phones?: Array<string | null | undefined>;
    excludeMemberId?: string;
    excludeUserId?: string;
  },
): Promise<ChurchContactConflict[]> {
  const emails = [
    ...new Set(
      (input.emails ?? [])
        .map((e) => normalizeChurchContactEmail(e))
        .filter(Boolean) as string[],
    ),
  ];
  const phones = collectNormalizedPhones(input.phones ?? []);
  const conflicts: ChurchContactConflict[] = [];
  if (emails.length === 0 && phones.length === 0) return conflicts;

  for (const email of emails) {
    const user = await prisma.user.findFirst({
      where: {
        churchId,
        email,
        ...(input.excludeUserId ? { id: { not: input.excludeUserId } } : {}),
      },
      select: { id: true, email: true, firstName: true, lastName: true },
    });
    if (user) {
      if (isReleasedUserEmail(user.email)) continue;
      conflicts.push({
        field: 'email',
        value: email,
        kind: 'user',
        id: user.id,
        displayName: displayName(user.firstName, user.lastName),
      });
      continue;
    }

    const member = await prisma.member.findFirst({
      where: {
        churchId,
        deletedAt: null,
        ...(input.excludeMemberId ? { id: { not: input.excludeMemberId } } : {}),
        AND: [
          {
            OR: [
              { email: { equals: email, mode: 'insensitive' } },
              { workEmail: { equals: email, mode: 'insensitive' } },
            ],
          },
          ...(input.excludeUserId
            ? [{ OR: [{ userId: null }, { userId: { not: input.excludeUserId } }] }]
            : []),
        ],
      },
      select: { id: true, firstName: true, lastName: true },
    });
    if (member) {
      conflicts.push({
        field: 'email',
        value: email,
        kind: 'member',
        id: member.id,
        displayName: displayName(member.firstName, member.lastName),
      });
    }
  }

  if (phones.length === 0) return conflicts;

  for (const phone of phones) {
    const userHit = await prisma.user.findFirst({
      where: {
        churchId,
        phoneNormalized: phone,
        ...(input.excludeUserId ? { id: { not: input.excludeUserId } } : {}),
      },
      select: { id: true, firstName: true, lastName: true, phone: true },
    });
    if (!userHit) {
      const legacyUsers = await prisma.user.findMany({
        where: {
          churchId,
          phone: { not: null },
          ...(input.excludeUserId ? { id: { not: input.excludeUserId } } : {}),
        },
        select: { id: true, firstName: true, lastName: true, phone: true, phoneNormalized: true },
        take: 250,
      });
      const legacyUser = legacyUsers.find(
        (u) =>
          u.phoneNormalized !== phone &&
          u.phone &&
          normalizeChurchContactPhone(u.phone) === phone,
      );
      if (legacyUser) {
        conflicts.push({
          field: 'phone',
          value: phone,
          kind: 'user',
          id: legacyUser.id,
          displayName: displayName(legacyUser.firstName, legacyUser.lastName),
        });
        continue;
      }
    }
    if (userHit) {
      conflicts.push({
        field: 'phone',
        value: phone,
        kind: 'user',
        id: userHit.id,
        displayName: displayName(userHit.firstName, userHit.lastName),
      });
      continue;
    }

    const indexedMember = await prisma.memberContactPhone.findFirst({
      where: {
        churchId,
        normalized: phone,
        member: {
          deletedAt: null,
          ...(input.excludeMemberId ? { id: { not: input.excludeMemberId } } : {}),
          ...(input.excludeUserId
            ? { OR: [{ userId: null }, { userId: { not: input.excludeUserId } }] }
            : {}),
        },
      },
      include: {
        member: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    if (indexedMember) {
      conflicts.push({
        field: 'phone',
        value: phone,
        kind: 'member',
        id: indexedMember.member.id,
        displayName: displayName(
          indexedMember.member.firstName,
          indexedMember.member.lastName,
        ),
      });
      continue;
    }

    let memberHit: {
      id: string;
      firstName: string;
      lastName: string;
      phone: string | null;
      cellPhone: string | null;
      homePhone: string | null;
      workPhone: string | null;
    } | undefined;
    if (!memberHit) {
      const exact = await prisma.member.findFirst({
        where: {
          churchId,
          deletedAt: null,
          ...(input.excludeMemberId ? { id: { not: input.excludeMemberId } } : {}),
          ...(input.excludeUserId
            ? { OR: [{ userId: null }, { userId: { not: input.excludeUserId } }] }
            : {}),
          OR: [
            { phone },
            { cellPhone: phone },
            { homePhone: phone },
            { workPhone: phone },
          ],
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          cellPhone: true,
          homePhone: true,
          workPhone: true,
        },
      });
      if (exact && memberPhoneFields(exact).includes(phone)) {
        memberHit = exact;
      }
    }
    if (!memberHit) {
      const bounded = await prisma.member.findMany({
        where: {
          churchId,
          deletedAt: null,
          ...(input.excludeMemberId ? { id: { not: input.excludeMemberId } } : {}),
          ...(input.excludeUserId
            ? { OR: [{ userId: null }, { userId: { not: input.excludeUserId } }] }
            : {}),
          OR: [
            { phone: { not: null } },
            { cellPhone: { not: null } },
            { homePhone: { not: null } },
            { workPhone: { not: null } },
          ],
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          cellPhone: true,
          homePhone: true,
          workPhone: true,
        },
        take: MEMBER_PHONE_CONFLICT_SCAN_CAP,
      });
      memberHit = bounded.find((m) => memberPhoneFields(m).includes(phone));
    }
    if (memberHit) {
      conflicts.push({
        field: 'phone',
        value: phone,
        kind: 'member',
        id: memberHit.id,
        displayName: displayName(memberHit.firstName, memberHit.lastName),
      });
    }
  }

  return conflicts;
}

export function conflictMessage(_c?: ChurchContactConflict): string {
  return CONTACT_IDENTITY_EXISTS_MESSAGE;
}

export async function assertChurchContactUnique(
  prisma: ContactIdentityPrisma,
  churchId: string,
  input: Parameters<typeof findChurchContactConflicts>[2],
): Promise<void> {
  const conflicts = await findChurchContactConflicts(prisma, churchId, input);
  if (conflicts.length > 0) {
    throw new ConflictException({
      message: CONTACT_IDENTITY_EXISTS_MESSAGE,
      error: 'ContactIdentityExists',
    });
  }
}