import { ForbiddenException } from '@nestjs/common';
import { MinistryCellsService } from './ministry-cells.service';

describe('MinistryCellsService org ministers roster', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  it('listOrgMinisters rejects users without hub leadership', async () => {
    const access = {
      assertCanAccess: jest.fn().mockResolvedValue({ role: 'cellLeader', leaderBranchId: 'b1' }),
    };
    const prisma = { user: { count: jest.fn() } };
    const svc = new MinistryCellsService(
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
    const user = { userId: 'u1', churchId: churchA } as never;
    await expect(svc.listOrgMinisters(user, churchA, 'zone')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});