import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ModuleToursService } from './module-tours.service';

describe('Module tours tenant isolation', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const userA = 'user-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  const prisma = {
    church: { findFirst: jest.fn() },
    user: { findFirst: jest.fn() },
    userModuleTourProgress: { upsert: jest.fn() },
  };

  const service = new ModuleToursService(prisma as never);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.church.findFirst.mockResolvedValue({ id: churchA });
  });

  it('upsert rejects when user is not in the JWT church workspace', async () => {
    prisma.user.findFirst.mockResolvedValue(null);

    await expect(
      service.upsertProgress(userA, churchA, 'settings', {
        status: 'dismissed',
        version: 2,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.userModuleTourProgress.upsert).not.toHaveBeenCalled();
  });

  it('upsert scopes progress to userId + churchId from the service call', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: userA });
    prisma.userModuleTourProgress.upsert.mockResolvedValue({
      tourId: 'settings',
      seenVersion: 2,
      status: 'completed',
      updatedAt: new Date(),
    });

    await service.upsertProgress(userA, churchA, 'settings', {
      status: 'completed',
      version: 2,
    });

    expect(prisma.userModuleTourProgress.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_churchId_tourId: { userId: userA, churchId: churchA, tourId: 'settings' } },
      }),
    );
  });

  it('upsert returns not found for missing church', async () => {
    prisma.church.findFirst.mockResolvedValue(null);

    await expect(
      service.upsertProgress(userA, churchA, 'settings', {
        status: 'dismissed',
        version: 2,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});