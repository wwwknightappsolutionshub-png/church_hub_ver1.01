import { MinistryCellsService } from './ministry-cells.service';

describe('cell minister candidate exclusions', () => {
  const churchId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const admin = { userId: 'admin-1', churchId, roles: ['ADMIN'] } as never;

  it('excludes users who lead another cell or hold branch deputy roles', async () => {
    const eligible = {
      id: 'user-eligible',
      firstName: 'Eli',
      lastName: 'Gible',
      email: 'eli@church.test',
    };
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
      user: {
        findMany: jest.fn().mockResolvedValue([eligible]),
        findFirst: jest.fn(),
      },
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
    );

    const result = await service.listCellMinisterCandidates(admin, churchId, {
      search: 'eli',
    });

    expect(result).toEqual([eligible]);
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { notIn: expect.arrayContaining([ministerOther, deputyUser]) },
        }),
      }),
    );
  });
});