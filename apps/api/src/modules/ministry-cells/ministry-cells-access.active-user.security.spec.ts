import { ForbiddenException } from '@nestjs/common';
import { MinistryCellsAccessService } from './ministry-cells-access.service';

describe('MinistryCellsAccessService active user gate', () => {
  const churchId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  it('denies inactive users even if JWT session is valid', async () => {
    const prisma = {
      church: {
        findUnique: jest.fn().mockResolvedValue({ settings: {} }),
      },
      userRole: { findMany: jest.fn().mockResolvedValue([{ role: { name: 'ADMIN' } }]) },
      user: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      cellBranch: { findFirst: jest.fn() },
      cellProvince: { findFirst: jest.fn() },
      cellLeadershipDeputy: { findMany: jest.fn().mockResolvedValue([]) },
      cellOrgUnit: { findFirst: jest.fn() },
    };
    const access = new MinistryCellsAccessService(prisma as never);
    await expect(
      access.assertCanAccess(
        { userId: 'u1', churchId, email: 'x@test' } as never,
        churchId,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});