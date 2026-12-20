import { AuthService } from './auth.service';

describe('AuthService.requestMagicLink quota (no account)', () => {
  it('does not count toward per-email cap when no tenant would receive mail', async () => {
    const tryConsumeMagicLinkRequestQuota = jest.fn().mockResolvedValue(true);
    const issueAuthLinkForUser = jest.fn();
    const ctx = {
      accessLimit: { tryConsumeMagicLinkRequestQuota },
      findActiveTenantUsersForMagicLink: jest.fn().mockResolvedValue([]),
      issueAuthLinkForUser,
      issueMagicLinkBatch: jest.fn(),
      prisma: {},
    };

    await AuthService.prototype.requestMagicLink.call(ctx, 'nobody@test.com');

    expect(tryConsumeMagicLinkRequestQuota).toHaveBeenCalledWith('nobody@test.com', undefined, {
      countTowardEmailCap: false,
    });
    expect(issueAuthLinkForUser).not.toHaveBeenCalled();
  });
});