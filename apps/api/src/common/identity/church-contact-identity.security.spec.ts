import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  assertChurchContactUnique,
  assertContactIdentityExcludeAllowed,
  findChurchContactConflicts,
} from './church-contact-identity.util';

describe('church contact identity policy', () => {
  const churchId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const churchB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const actorId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

  it('ignores inactive users with released placeholder email', async () => {
    const prisma = {
      user: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'u-released',
          email: 'released.u-released@churchhub.invalid',
          firstName: 'Old',
          lastName: 'Account',
        }),
      },
      member: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
      },
      memberContactPhone: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    await expect(
      assertChurchContactUnique(prisma as never, churchId, {
        emails: ['released.u-released@churchhub.invalid'],
      }),
    ).resolves.toBeUndefined();
    expect(prisma.user.findFirst).toHaveBeenCalled();
  });

  it('rejects duplicate email on another member', async () => {
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue(null) },
      member: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'm1',
          firstName: 'Jane',
          lastName: 'Doe',
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      memberContactPhone: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    await expect(
      assertChurchContactUnique(prisma as never, churchId, {
        emails: ['jane@church.test'],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('does not leak member id or display name in conflict response', async () => {
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue(null) },
      member: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'm1',
          firstName: 'Jane',
          lastName: 'Doe',
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      memberContactPhone: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    try {
      await assertChurchContactUnique(prisma as never, churchId, {
        emails: ['jane@church.test'],
      });
      fail('expected conflict');
    } catch (err) {
      expect(err).toBeInstanceOf(ConflictException);
      const body = (err as ConflictException).getResponse() as Record<string, unknown>;
      expect(body.error).toBe('ContactIdentityExists');
      expect(body.message).toBeTruthy();
      expect(body.conflicts).toBeUndefined();
      expect(JSON.stringify(body)).not.toContain('m1');
      expect(JSON.stringify(body)).not.toContain('Jane');
    }
  });

  it('allows same member when excluded', async () => {
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue(null) },
      member: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
      },
      memberContactPhone: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    await expect(
      assertChurchContactUnique(prisma as never, churchId, {
        emails: ['jane@church.test'],
        excludeMemberId: 'm1',
      }),
    ).resolves.toBeUndefined();
  });

  it('scopes conflict lookup to the provided churchId', async () => {
    const userFindFirst = jest.fn().mockResolvedValue(null);
    const memberFindFirst = jest.fn().mockResolvedValue(null);
    const prisma = {
      user: { findFirst: userFindFirst, findMany: jest.fn().mockResolvedValue([]) },
      member: { findFirst: memberFindFirst, findMany: jest.fn().mockResolvedValue([]) },
      memberContactPhone: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    await findChurchContactConflicts(prisma as never, churchId, {
      emails: ['probe@example.com'],
    });
    expect(userFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ churchId, email: 'probe@example.com' }),
      }),
    );
    expect(memberFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ churchId }),
      }),
    );
    expect(userFindFirst.mock.calls[0][0].where.churchId).not.toBe(churchB);
  });

  it('denies excludeMemberId for another member without manage access', async () => {
    const prisma = {
      user: { findFirst: jest.fn() },
      member: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'member-other',
          userId: 'other-user',
        }),
      },
    };
    await expect(
      assertContactIdentityExcludeAllowed(prisma as never, churchId, actorId, false, {
        excludeMemberId: 'member-other',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows staff edit when both excludeUserId and excludeMemberId match linked rows', async () => {
    const memberFindFirst = jest.fn().mockResolvedValue(null);
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue(null) },
      member: {
        findFirst: memberFindFirst,
        findMany: jest.fn().mockResolvedValue([]),
      },
      memberContactPhone: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const conflicts = await findChurchContactConflicts(prisma as never, churchId, {
      emails: ['pastor@test.com'],
      excludeUserId: actorId,
      excludeMemberId: 'member-self',
    });
    expect(conflicts).toEqual([]);
    expect(memberFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          churchId,
          deletedAt: null,
          id: { not: 'member-self' },
        }),
      }),
    );
  });

  it('allows staff edit email when member row is linked to excludeUserId', async () => {
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue(null) },
      member: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
      memberContactPhone: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const conflicts = await findChurchContactConflicts(prisma as never, churchId, {
      emails: ['pastor@test.com'],
      excludeUserId: actorId,
    });
    expect(conflicts).toEqual([]);
    const memberQuery = prisma.member.findFirst.mock.calls[0]?.[0]?.where;
    expect(memberQuery?.AND).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          OR: [{ userId: null }, { userId: { not: actorId } }],
        }),
      ]),
    );
  });

  it('rejects exclude user outside tenant', async () => {
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue(null) },
      member: { findFirst: jest.fn() },
    };
    await expect(
      assertContactIdentityExcludeAllowed(prisma as never, churchId, actorId, true, {
        excludeUserId: 'user-out-of-tenant',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});