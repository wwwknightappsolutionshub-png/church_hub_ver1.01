import { ForbiddenException } from '@nestjs/common';
import { MinistryCellsAccessService } from './ministry-cells-access.service';

describe('Cell roll call workspace isolation', () => {
  const churchId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const ownBranch = 'branch-owned';
  const otherBranch = 'branch-other';
  const provincialUser = { userId: 'prov-user', churchId, roles: ['CELL_MINISTER'] };

  it('denies provincial leader roll-call write on cells in their province (minister-only)', async () => {
    const prisma = {
      church: { findUnique: jest.fn().mockResolvedValue({ settings: {} }) },
      user: {
        findFirst: jest.fn().mockImplementation(({ where }: { where: { id?: string } }) =>
          Promise.resolve(where?.id ? { id: where.id, isActive: true } : null),
        ),
      },
      userRole: { findMany: jest.fn().mockResolvedValue([]) },
      cellProvince: {
        findFirst: jest.fn().mockResolvedValue({ id: 'prov-1' }),
      },
      cellBranch: {
        findFirst: jest.fn().mockImplementation(({ where }: { where: { id?: string; leaderUserId?: string } }) => {
          if (where.id === otherBranch) {
            return Promise.resolve({ id: otherBranch, leaderUserId: 'someone-else' });
          }
          return Promise.resolve(null);
        }),
      },
      cellLeadershipDeputy: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const access = new MinistryCellsAccessService(prisma as never);
    await expect(
      access.assertBranchMinisterWrite(provincialUser as never, churchId, otherBranch),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows primary cell minister on their branch', async () => {
    const minister = { userId: 'min-user', churchId, roles: ['CELL_MINISTER'] };
    const prisma = {
      church: { findUnique: jest.fn().mockResolvedValue({ settings: {} }) },
      user: {
        findFirst: jest.fn().mockImplementation(({ where }: { where: { id?: string } }) =>
          Promise.resolve(where?.id ? { id: where.id, isActive: true } : null),
        ),
      },
      userRole: { findMany: jest.fn().mockResolvedValue([]) },
      cellProvince: { findFirst: jest.fn().mockResolvedValue(null) },
      cellBranch: {
        findFirst: jest.fn().mockImplementation(({ where }: { where: { id?: string; leaderUserId?: string } }) => {
          if (where.leaderUserId === minister.userId) {
            return Promise.resolve({ id: ownBranch });
          }
          if (where.id === ownBranch) {
            return Promise.resolve({ id: ownBranch, leaderUserId: minister.userId });
          }
          return Promise.resolve(null);
        }),
      },
      cellLeadershipDeputy: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const access = new MinistryCellsAccessService(prisma as never);
    await expect(
      access.assertBranchMinisterWrite(minister as never, churchId, ownBranch),
    ).resolves.toBeDefined();
  });
});