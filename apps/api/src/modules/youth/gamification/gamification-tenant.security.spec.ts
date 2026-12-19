import { NotFoundException } from '@nestjs/common';
import { YouthGamificationService } from './gamification.service';

describe('YouthGamificationService tenant security', () => {
  const prisma = {
    member: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
    memberGamification: { upsert: jest.fn(), update: jest.fn(), findUnique: jest.fn(), create: jest.fn() },
    youthUserLevel: { upsert: jest.fn() },
    youthPointLedger: { create: jest.fn() },
    badge: { findUnique: jest.fn() },
    memberBadge: { upsert: jest.fn() },
  };

  const service = new YouthGamificationService(prisma as never);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('awardPoints rejects member from another church', async () => {
    prisma.member.findFirst.mockResolvedValue(null);

    await expect(service.awardPoints('member-b', 10, 'church-a')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.member.findFirst).toHaveBeenCalledWith({
      where: { id: 'member-b', churchId: 'church-a', deletedAt: null },
      select: { id: true },
    });
    expect(prisma.memberGamification.upsert).not.toHaveBeenCalled();
  });

  it('issueBadge rejects foreign member before touching badge', async () => {
    prisma.member.findFirst.mockResolvedValue(null);

    await expect(service.issueBadge('church-a', 'member-b', 'badge-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.badge.findUnique).not.toHaveBeenCalled();
  });
});