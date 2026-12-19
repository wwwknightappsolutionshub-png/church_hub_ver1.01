import { BadRequestException } from '@nestjs/common';
import { MinistryCellsService } from './ministry-cells.service';

describe('MinistryCellsService mutation tenant guards', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const foreignUser = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const foreignBranch = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const foreignMember = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

  function makeService(prismaOverrides: Record<string, unknown>) {
    const prisma = {
      cellBranch: { findFirst: jest.fn() },
      user: { findFirst: jest.fn() },
      member: { findFirst: jest.fn() },
      cellReminder: { create: jest.fn() },
      cellPrayerRequest: { create: jest.fn() },
      ...prismaOverrides,
    };
    const access = {
      assertLeadership: jest.fn().mockResolvedValue(undefined),
      assertBranchAccess: jest.fn().mockResolvedValue(undefined),
    };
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
    return { svc, prisma, access };
  }

  it('createReminder rejects userId outside church', async () => {
    const { svc, prisma } = makeService({
      user: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    });
    const user = { userId: 'admin', churchId: churchA } as never;
    await expect(
      svc.createReminder(user, churchA, {
        userId: foreignUser,
        title: 'Ping',
        remindAt: new Date().toISOString(),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: foreignUser, churchId: churchA, isActive: true },
      }),
    );
  });

  it('createReminder rejects branchId outside church', async () => {
    const { svc, prisma } = makeService({
      cellBranch: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    });
    const user = { userId: 'admin', churchId: churchA } as never;
    await expect(
      svc.createReminder(user, churchA, {
        branchId: foreignBranch,
        title: 'Ping',
        remindAt: new Date().toISOString(),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.cellBranch.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: foreignBranch, churchId: churchA },
      }),
    );
  });

  it('createPrayer rejects memberId outside church', async () => {
    const { svc, prisma } = makeService({
      member: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    });
    const user = { userId: 'u1', churchId: churchA } as never;
    await expect(
      svc.createPrayer(user, churchA, 'branch-1', {
        title: 'Pray',
        memberId: foreignMember,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.member.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: foreignMember, churchId: churchA, deletedAt: null },
      }),
    );
  });
});