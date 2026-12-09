import { ForbiddenException } from '@nestjs/common';
import { MinistryCellsService } from './ministry-cells.service';

describe('WSF member search', () => {
  const prisma = {
    cellBranch: { findFirst: jest.fn().mockResolvedValue({ id: 'b1', name: 'North', leaderUserId: 'u1' }) },
    cellBranchMember: { findMany: jest.fn().mockResolvedValue([]) },
    member: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'm1', firstName: 'Ada', lastName: 'Lovelace', zip: 'SW1A 1AA', email: 'ada@example.com' },
      ]),
    },
  };
  const access = { assertCanAccess: jest.fn() };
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
  );

  it('returns name and postcode for the cell leader only', async () => {
    access.assertCanAccess.mockResolvedValue({
      role: 'cellLeader',
      leaderBranchId: 'b1',
      deputyBranchIds: [],
      isDeputy: false,
    });
    const rows = await service.searchWsfMembers({ userId: 'u1', churchId: 'c1' } as never, 'c1', 'Ada');
    expect(rows).toEqual([{ id: 'm1', name: 'Ada Lovelace', postcode: 'SW1A 1AA' }]);
    expect(JSON.stringify(rows)).not.toContain('ada@example.com');
    expect(prisma.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ churchId: 'c1' }),
      }),
    );
  });

  it('rejects a church admin from the cell search', async () => {
    access.assertCanAccess.mockResolvedValue({
      role: 'admin',
      leaderBranchId: null,
      deputyBranchIds: [],
      isDeputy: false,
    });
    await expect(
      service.searchWsfMembers({ userId: 'admin', churchId: 'c1' } as never, 'c1', 'Ada'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
