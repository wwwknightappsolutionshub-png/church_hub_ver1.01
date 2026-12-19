import { NotFoundException } from '@nestjs/common';
import { MinistryCellsService } from './ministry-cells.service';

describe('Ministry cells form definition IDOR', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const churchB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const formB = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const adminA = { userId: 'admin-a', churchId: churchA, email: 'a@test' };

  function build() {
    const prisma = {
      cellFormDefinition: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findFirstOrThrow: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
        findMany: jest.fn(),
      },
    };
    const access = {
      assertLeadership: jest.fn().mockResolvedValue({ role: 'admin' }),
      assertCanAccess: jest.fn(),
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
    return { service, prisma, access };
  }

  it('upsertForm cannot update a form belonging to another church', async () => {
    const { service, prisma } = build();
    await expect(
      service.upsertForm(adminA as never, churchA, {
        id: formB,
        kind: 'WEEKLY_REPORT',
        name: 'Hijacked',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.cellFormDefinition.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: formB, churchId: churchA },
      }),
    );
  });
});