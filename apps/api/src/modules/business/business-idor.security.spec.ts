import { NotFoundException } from '@nestjs/common';
import { BusinessService } from './business.service';

describe('BusinessService cross-tenant IDOR', () => {
  const churchA = '11111111-1111-4111-8111-111111111111';
  const profileB = '22222222-2222-4222-8222-222222222222';

  const prisma = {
    businessProfile: {
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    member: { findFirst: jest.fn() },
  };

  const service = new BusinessService(prisma as never, {} as never, {} as never);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('getProfile scopes by churchId (IDOR contract)', async () => {
    await service.getProfile(churchA, profileB);
    expect(prisma.businessProfile.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: profileB, churchId: churchA },
      }),
    );
  });

  it('updateProfile rejects foreign profile before update', async () => {
    prisma.businessProfile.findFirst.mockResolvedValue(null);
    await expect(service.updateProfile(churchA, profileB, { tagline: 'hack' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.businessProfile.update).not.toHaveBeenCalled();
  });

  it('createProfile ties memberId to churchId', async () => {
    prisma.member.findFirst.mockResolvedValue(null);
    await expect(
      service.createProfile(churchA, {
        memberId: 'member-b',
        businessName: 'Fake',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.member.findFirst).toHaveBeenCalledWith({
      where: { id: 'member-b', churchId: churchA },
    });
  });
});