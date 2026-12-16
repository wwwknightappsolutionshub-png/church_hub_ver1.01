import { MinistryCellsService } from './ministry-cells.service';

describe('cell minister candidate exclusions', () => {
  const churchId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const admin = { userId: 'admin-1', churchId, roles: ['ADMIN'] } as never;

  it('excludes users who lead another cell or hold branch deputy roles', async () => {
    const eligibleUserId = 'user-eligible';
    const ministerOther = 'user-minister-other';
    const deputyUser = 'user-deputy';

    const prisma = {
      cellBranch: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'branch-a', leaderUserId: ministerOther },
          { id: 'branch-b', leaderUserId: null },
        ]),
      },
      cellLeadershipDeputy: {
        findMany: jest.fn().mockResolvedValue([{ userId: deputyUser }]),
      },
      member: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'member-eligible',
            userId: eligibleUserId,
            firstName: 'Eli',
            lastName: 'Gible',
            email: 'eli@church.test',
            workEmail: null,
            user: { id: eligibleUserId, isActive: true },
          },
          {
            id: 'member-deputy',
            userId: deputyUser,
            firstName: 'Dep',
            lastName: 'Uty',
            email: 'dep@church.test',
            workEmail: null,
            user: { id: deputyUser, isActive: true },
          },
        ]),
      },
      user: { findFirst: jest.fn() },
    };

    const access = {
      assertLeadership: jest.fn().mockResolvedValue(undefined),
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
      {} as never,
      {} as never,
      {} as never,
    );

    const result = await service.listCellMinisterCandidates(admin, churchId, {
      search: 'eli',
    });

    expect(result).toEqual([
      {
        memberId: 'member-eligible',
        userId: eligibleUserId,
        id: eligibleUserId,
        firstName: 'Eli',
        lastName: 'Gible',
        email: 'eli@church.test',
        needsLogin: false,
      },
    ]);
    expect(prisma.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ churchId, deletedAt: null }),
      }),
    );
  });
});