import { AuthAccessLimitService } from './auth-access-limit.service';

describe('AuthAccessLimitService.tryConsumeMagicLinkRequestQuota', () => {
  it('allows up to 5 email requests per window', async () => {
    const cache = {
      increment: jest.fn().mockImplementation(async (key: string) => {
        if (key.startsWith('auth:magic-req:email:')) {
          return cache.emailCount++;
        }
        return 1;
      }),
      emailCount: 1,
    };
    const svc = new AuthAccessLimitService(cache as never);

    for (let i = 0; i < 5; i++) {
      await expect(
        svc.tryConsumeMagicLinkRequestQuota('a@b.com', '1.2.3.4', { countTowardEmailCap: true }),
      ).resolves.toBe(true);
    }
    await expect(
      svc.tryConsumeMagicLinkRequestQuota('a@b.com', '1.2.3.4', { countTowardEmailCap: true }),
    ).resolves.toBe(false);
  });

  it('blocks when IP exceeds 30 requests per window', async () => {
    let ipCount = 0;
    const cache = {
      increment: jest.fn().mockImplementation(async (key: string) => {
        if (key.startsWith('auth:magic-req:ip:')) {
          ipCount += 1;
          return ipCount;
        }
        return 1;
      }),
    };
    const svc = new AuthAccessLimitService(cache as never);

    for (let i = 0; i < 30; i++) {
      await expect(
        svc.tryConsumeMagicLinkRequestQuota(`user${i}@b.com`, '9.9.9.9'),
      ).resolves.toBe(true);
    }
    await expect(svc.tryConsumeMagicLinkRequestQuota('last@b.com', '9.9.9.9')).resolves.toBe(
      false,
    );
  });
});