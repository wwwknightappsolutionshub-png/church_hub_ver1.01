import { ForbiddenException } from '@nestjs/common';
import { ChopSubmitAccessService } from './chop-submit-access.service';

describe('ChopSubmitAccessService', () => {
  const churchId = '11111111-1111-4111-8111-111111111111';
  const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  const prisma = { user: { findFirst: jest.fn() } };
  const moduleAccess = { assertCommunityHubAccess: jest.fn() };
  const grants = { decision: jest.fn() };
  const authzDenial = { recordDenial: jest.fn() };

  const service = new ChopSubmitAccessService(
    prisma as never,
    moduleAccess as never,
    grants as never,
    authzDenial as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    grants.decision.mockResolvedValue({ allow: [], deny: [] });
  });

  it('denies inactive users', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(service.assertCanUseChopModule(userId, churchId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('denies when module grant blocks CHOP', async () => {
    prisma.user.findFirst
      .mockResolvedValueOnce({ id: userId })
      .mockResolvedValueOnce({
        id: userId,
        roles: [{ role: { name: 'MEMBER' } }],
      });
    moduleAccess.assertCommunityHubAccess.mockResolvedValue(true);
    grants.decision.mockResolvedValue({ allow: [], deny: ['/dashboard/chop-attendance'] });
    await expect(service.assertCanUseChopModule(userId, churchId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});