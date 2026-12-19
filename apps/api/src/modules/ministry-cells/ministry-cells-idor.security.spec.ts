import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { MinistryCellsAccessService } from './ministry-cells-access.service';
import { MinistryCellsMapService } from './ministry-cells-map.service';
import { MinistryCellsService } from './ministry-cells.service';

describe('Ministry cells cross-tenant IDOR', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const churchB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const branchB = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const ministerA = { userId: 'user-a', churchId: churchA, roles: ['CELL_MINISTER'] };
  const ministerB = { userId: 'user-b', churchId: churchB, roles: ['CELL_MINISTER'] };

  function accessWithBranch(branchId: string | null, churchId: string) {
    const prisma = {
      church: {
        findUnique: jest.fn().mockResolvedValue({ settings: {} }),
      },
      user: {
        findFirst: jest.fn().mockImplementation(({ where }: { where: { id?: string } }) =>
          Promise.resolve(where?.id ? { id: where.id } : null),
        ),
      },
      userRole: { findMany: jest.fn().mockResolvedValue([]) },
      cellProvince: { findFirst: jest.fn().mockResolvedValue(null) },
      cellBranch: {
        findFirst: jest.fn().mockImplementation(({ where }: { where: { churchId?: string; leaderUserId?: string; id?: string } }) => {
          if (where.id === branchB && where.churchId === churchB) {
            return Promise.resolve({ id: branchB, churchId: churchB, leaderUserId: 'user-b' });
          }
          if (where.leaderUserId === ministerA.userId && where.churchId === churchA) {
            return Promise.resolve(branchId ? { id: branchId } : null);
          }
          return Promise.resolve(null);
        }),
      },
      cellLeadershipDeputy: { findMany: jest.fn().mockResolvedValue([]) },
    };
    return new MinistryCellsAccessService(prisma as never);
  }

  it('denies church A minister access to church B branch', async () => {
    const access = accessWithBranch('branch-a', churchA);
    await expect(
      access.assertBranchAccess(ministerA as never, churchA, branchB),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('denies church B minister when JWT churchId does not match route church', async () => {
    const access = accessWithBranch('branch-a', churchA);
    await expect(
      access.assertBranchAccess(ministerB as never, churchA, 'branch-a'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('denies cell minister access to another branch in the same church', async () => {
    const branchOwned = 'branch-owned';
    const otherBranch = 'branch-other';
    const prisma = {
      church: { findUnique: jest.fn().mockResolvedValue({ settings: {} }) },
      user: {
        findFirst: jest.fn().mockResolvedValue({ id: ministerA.userId }),
      },
      userRole: { findMany: jest.fn().mockResolvedValue([]) },
      cellProvince: { findFirst: jest.fn().mockResolvedValue(null) },
      cellBranch: {
        findFirst: jest.fn().mockImplementation(({ where }: { where: { id?: string; leaderUserId?: string; churchId?: string } }) => {
          if (where.leaderUserId === ministerA.userId && where.churchId === churchA) {
            return Promise.resolve({ id: branchOwned });
          }
          if (where.id === otherBranch && where.churchId === churchA) {
            return Promise.resolve({ id: otherBranch, provinceId: 'prov-1' });
          }
          return Promise.resolve(null);
        }),
      },
      cellLeadershipDeputy: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const access = new MinistryCellsAccessService(prisma as never);
    await expect(
      access.assertBranchAccess(ministerA as never, churchA, otherBranch),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('assign minister rejects leader already leading another branch in same church', async () => {
    const prisma = {
      church: { findUnique: jest.fn().mockResolvedValue({ settings: {} }) },
      user: {
        findFirst: jest.fn().mockResolvedValue({ id: 'leader-1', churchId: churchA, isActive: true }),
      },
      cellBranch: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'shell-id',
            churchId: churchA,
            leaderUserId: null,
            name: 'Shell',
          })
          .mockResolvedValueOnce({ id: 'other-branch', name: 'Other Cell' }),
        update: jest.fn(),
      },
      role: { upsert: jest.fn(), findUnique: jest.fn() },
      userRole: { upsert: jest.fn() },
      notification: { create: jest.fn() },
    };
    const access = {
      assertLeadership: jest.fn(),
      assertModuleEnabled: jest.fn(),
    };
    const service = new MinistryCellsService(
      prisma as never,
      access as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { append: jest.fn() } as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.assignBranchMinister(
        { userId: 'admin', churchId: churchA, roles: ['ADMIN'] } as never,
        churchA,
        'shell-id',
        { leaderUserId: 'leader-1' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  function ministryCellsEnabledPrisma() {
    return {
      church: {
        findUnique: jest.fn().mockResolvedValue({
          settings: { tenantModules: { ministryCells: true } },
        }),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue({ id: 'user-a' }),
      },
      userRole: { findMany: jest.fn().mockResolvedValue([{ role: { name: 'ADMIN' } }]) },
      cellProvince: { findFirst: jest.fn().mockResolvedValue(null) },
      cellBranch: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
      },
      cellLeadershipDeputy: { findMany: jest.fn().mockResolvedValue([]) },
    };
  }

  it('cell map denies cross-tenant churchId before loading branches (IDOR)', async () => {
    const prisma = ministryCellsEnabledPrisma();
    const access = new MinistryCellsAccessService(prisma as never);
    const cache = { get: jest.fn(), set: jest.fn() };
    const map = new MinistryCellsMapService(
      prisma as never,
      access,
      { lookupPostcode: jest.fn() } as never,
      cache as never,
    );
  const adminA = { userId: 'user-a', churchId: churchA, roles: ['ADMIN'] };

    await expect(map.getCellMapPins(adminA as never, churchB)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.cellBranch.findMany).not.toHaveBeenCalled();
  });

  it('cell map branch query is scoped to route churchId (IDOR contract)', async () => {
    const prisma = ministryCellsEnabledPrisma();
    const access = new MinistryCellsAccessService(prisma as never);
    const cache = { get: jest.fn().mockResolvedValue(null), set: jest.fn() };
    const map = new MinistryCellsMapService(
      prisma as never,
      access,
      { lookupPostcode: jest.fn() } as never,
      cache as never,
    );
    const adminA = { userId: 'user-a', churchId: churchA, roles: ['ADMIN'] };

    await map.getCellMapPins(adminA as never, churchA);

    expect(prisma.cellBranch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ churchId: churchA }),
      }),
    );
    expect(prisma.cellBranch.findMany.mock.calls[0][0].where.churchId).not.toBe(churchB);
  });

  it('provision leadership login scopes member by churchId (IDOR contract)', async () => {
    const memberId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const prisma = {
      member: {
        findFirst: jest.fn().mockResolvedValue({
          id: memberId,
          userId: 'leader-user',
          email: 'lead@example.com',
          workEmail: null,
          firstName: 'Lead',
          lastName: 'Er',
          phone: null,
        }),
      },
      user: {
        findFirst: jest.fn().mockImplementation(({ where }: { where: Record<string, unknown> }) => {
          if (where.id === 'leader-user') {
            return Promise.resolve({
              id: 'leader-user',
              mustChangePassword: false,
              lastLoginAt: new Date(),
              member: { id: memberId },
            });
          }
          return Promise.resolve(null);
        }),
      },
      cellBranch: { findFirst: jest.fn().mockResolvedValue(null) },
      cellLeadershipDeputy: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const access = { assertLeadership: jest.fn() };
    const service = new MinistryCellsService(
      prisma as never,
      access as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { append: jest.fn() } as never,
      {} as never,
      {} as never,
    );
    await service.provisionCellLeadershipMemberLogin(
      { userId: 'admin', churchId: churchA, roles: ['ADMIN'] } as never,
      churchA,
      memberId,
    );
    expect(prisma.member.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: memberId, churchId: churchA } }),
    );
  });

  it('denies cell membership leads hub when JWT church does not match route church', async () => {
    const access = accessWithBranch('branch-a', churchA);
    await expect(
      access.assertCellMembershipLeadsHub(
        { userId: 'admin-a', churchId: churchA, roles: ['ADMIN'] } as never,
        churchB,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});