import { BadRequestException } from '@nestjs/common';
import { resolveChurchLeaderUserId } from './cell-minister-role.util';

describe('resolveChurchLeaderUserId tenant isolation', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const foreignUser = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const foreignMember = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  it('rejects active users from another church', async () => {
    const prisma = {
      user: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ id: foreignUser }),
      },
      member: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    await expect(
      resolveChurchLeaderUserId(prisma as never, churchA, foreignUser),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('does not provision members from another church', async () => {
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue(null) },
      member: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    await expect(
      resolveChurchLeaderUserId(prisma as never, churchA, foreignMember),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.member.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: foreignMember, churchId: churchA, deletedAt: null },
      }),
    );
  });
});