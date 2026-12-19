import { NotFoundException } from '@nestjs/common';
import { PlatformService } from './platform.service';

describe('Platform tenant staff cross-tenant safety', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const churchB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const userB = 'user-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  const prisma = {
    user: {
      findFirst: jest.fn(),
      count: jest.fn(),
      updateMany: jest.fn(),
    },
    refreshToken: { updateMany: jest.fn() },
    church: { findUnique: jest.fn() },
  };
  const securityAudit = { append: jest.fn() };
  const provisioning = { provisionAdditionalStaff: jest.fn() };
  const service = new PlatformService(
    prisma as never,
    provisioning as never,
    {} as never,
    {} as never,
    {} as never,
    securityAudit as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('deactivate does not touch a user that belongs to another church', async () => {
    prisma.user.findFirst.mockResolvedValue(null);

    await expect(
      service.deactivateTenantStaffUser(churchA, userB, { userId: 'actor', email: 'ops@test' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('deactivate uses church-scoped updateMany', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: userB,
      churchId: churchB,
      email: 'pastor@b.test',
      isActive: true,
      roles: [{ role: { name: 'PASTOR' } }],
    });
    prisma.user.updateMany.mockResolvedValue({ count: 1 });
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    await service.deactivateTenantStaffUser(churchB, userB, { userId: 'actor', email: 'ops@test' });

    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: userB, churchId: churchB },
      data: { isActive: false },
    });
  });
});