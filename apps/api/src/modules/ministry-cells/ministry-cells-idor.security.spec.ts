import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { MinistryCellsAccessService } from './ministry-cells-access.service';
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
});