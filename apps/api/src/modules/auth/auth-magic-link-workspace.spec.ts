import { ConflictException } from '@nestjs/common';
import { AuthService } from './auth.service';

function authLinkCtx(partial: Record<string, unknown>) {
  const ctx = { ...partial } as Record<string, unknown>;
  const resolve = (AuthService.prototype as unknown as { resolveAuthLinkRecipient: Function })
    .resolveAuthLinkRecipient;
  ctx.resolveAuthLinkRecipient = resolve.bind(ctx);
  return ctx;
}

describe('AuthService.requestMagicLink workspace', () => {
  const churchA = { id: 'c-a', name: 'Church A', slug: 'church-a' };
  const churchB = { id: 'c-b', name: 'Church B', slug: 'church-b' };

  const tenantUser = (id: string, church: typeof churchA) => ({
    id,
    email: 'shared@test.com',
    phone: null,
    firstName: 'A',
    churchId: church.id,
    church,
    roles: [{ role: { name: 'MEMBER', scope: 'CHURCH' } }],
  });

  it('issues a multi-link batch when duplicate tenant email and church slug does not match one church', async () => {
    const issueMagicLinkBatch = jest.fn().mockResolvedValue(undefined);
    const issueAuthLinkForUser = jest.fn();
    const tenants = [tenantUser('u1', churchA), tenantUser('u2', churchB)];
    const ctx = {
      prisma: {
        church: { findFirst: jest.fn().mockResolvedValue(null) },
      },
      accessLimit: {
        tryConsumeMagicLinkRequestQuota: jest.fn().mockResolvedValue(true),
      },
      findActiveTenantUsersForMagicLink: jest.fn().mockResolvedValue(tenants),
      issueMagicLinkBatch,
      issueAuthLinkForUser,
    };

    const res = await AuthService.prototype.requestMagicLink.call(
      ctx,
      'shared@test.com',
      'bogus-slug',
    );
    expect(res.message).toMatch(/sent a link/i);
    expect(issueMagicLinkBatch).toHaveBeenCalled();
    expect(issueAuthLinkForUser).not.toHaveBeenCalled();
  });

  it('issues a single link when duplicate email but churchSlug matches one tenant', async () => {
    const user = tenantUser('u1', churchA);
    const issueAuthLinkForUser = jest.fn().mockResolvedValue(undefined);
    const issueMagicLinkBatch = jest.fn();
    const ctx = {
      prisma: {
        church: { findFirst: jest.fn().mockResolvedValue({ id: churchA.id }) },
      },
      accessLimit: {
        tryConsumeMagicLinkRequestQuota: jest.fn().mockResolvedValue(true),
      },
      findActiveTenantUsersForMagicLink: jest.fn().mockResolvedValue([user, tenantUser('u2', churchB)]),
      issueAuthLinkForUser,
      issueMagicLinkBatch,
    };

    const res = await AuthService.prototype.requestMagicLink.call(
      ctx,
      'shared@test.com',
      churchA.slug,
    );
    expect(res.message).toMatch(/sent a link/i);
    expect(issueAuthLinkForUser).toHaveBeenCalledWith(user, expect.anything());
    expect(issueMagicLinkBatch).not.toHaveBeenCalled();
  });

  it('issues a multi-link batch when duplicate tenant email and no church slug', async () => {
    const issueMagicLinkBatch = jest.fn().mockResolvedValue(undefined);
    const issueAuthLinkForUser = jest.fn();
    const tenants = [tenantUser('u1', churchA), tenantUser('u2', churchB)];
    const ctx = {
      accessLimit: {
        tryConsumeMagicLinkRequestQuota: jest.fn().mockResolvedValue(true),
      },
      findActiveTenantUsersForMagicLink: jest.fn().mockResolvedValue(tenants),
      issueMagicLinkBatch,
      issueAuthLinkForUser,
    };

    const res = await AuthService.prototype.requestMagicLink.call(ctx, 'shared@test.com');
    expect(res.message).toMatch(/sent a link/i);
    expect(issueMagicLinkBatch).toHaveBeenCalled();
    expect(issueAuthLinkForUser).not.toHaveBeenCalled();
  });

  it('issues link when exactly one active tenant matches email even with wrong church slug', async () => {
    const user = tenantUser('u1', churchA);
    const issueAuthLinkForUser = jest.fn().mockResolvedValue(undefined);
    const issueMagicLinkBatch = jest.fn();
    const ctx = {
      accessLimit: {
        tryConsumeMagicLinkRequestQuota: jest.fn().mockResolvedValue(true),
      },
      findActiveTenantUsersForMagicLink: jest.fn().mockResolvedValue([user]),
      issueAuthLinkForUser,
      issueMagicLinkBatch,
    };

    const res = await AuthService.prototype.requestMagicLink.call(
      ctx,
      'solo@test.com',
      'wrong-slug',
    );
    expect(res.message).toMatch(/sent a link/i);
    expect(issueAuthLinkForUser).toHaveBeenCalledWith(user, expect.anything());
    expect(issueMagicLinkBatch).not.toHaveBeenCalled();
  });

  it('issues link when exactly one active tenant matches email', async () => {
    const user = tenantUser('u1', churchA);
    const issueAuthLinkForUser = jest.fn().mockResolvedValue(undefined);
    const issueMagicLinkBatch = jest.fn();
    const ctx = authLinkCtx({
      accessLimit: {
        tryConsumeMagicLinkRequestQuota: jest.fn().mockResolvedValue(true),
      },
      findActiveTenantUsersForMagicLink: jest.fn().mockResolvedValue([user]),
      issueAuthLinkForUser,
      issueMagicLinkBatch,
    });

    const res = await AuthService.prototype.requestMagicLink.call(ctx, 'solo@test.com');
    expect(res.message).toMatch(/sent a link/i);
    expect(issueAuthLinkForUser).toHaveBeenCalledWith(user, expect.anything());
    expect(issueMagicLinkBatch).not.toHaveBeenCalled();
  });

  it('returns generic success without sending when daily quota exceeded', async () => {
    const user = tenantUser('u1', churchA);
    const issueAuthLinkForUser = jest.fn();
    const ctx = {
      accessLimit: {
        tryConsumeMagicLinkRequestQuota: jest.fn().mockResolvedValue(false),
      },
      findActiveTenantUsersForMagicLink: jest.fn().mockResolvedValue([user]),
      issueAuthLinkForUser,
      issueMagicLinkBatch: jest.fn(),
    };

    const res = await AuthService.prototype.requestMagicLink.call(ctx, 'solo@test.com');
    expect(res.message).toMatch(/sent a link/i);
    expect(issueAuthLinkForUser).not.toHaveBeenCalled();
    expect(ctx.accessLimit.tryConsumeMagicLinkRequestQuota).toHaveBeenCalledWith(
      'solo@test.com',
      undefined,
      { countTowardEmailCap: true },
    );
  });
});

describe('AuthService.requestPasswordReset workspace', () => {
  const churchA = { id: 'c-a', name: 'Church A', slug: 'church-a' };
  const churchB = { id: 'c-b', name: 'Church B', slug: 'church-b' };

  it('throws workspace conflict when duplicate email and no church slug', async () => {
    const issueAuthLinkForUser = jest.fn();
    const ctx = authLinkCtx({
      prisma: {
        user: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'u1',
              email: 'shared@test.com',
              phone: null,
              firstName: 'A',
              churchId: churchA.id,
              church: churchA,
            },
            {
              id: 'u2',
              email: 'shared@test.com',
              phone: null,
              firstName: 'B',
              churchId: churchB.id,
              church: churchB,
            },
          ]),
        },
      },
      issueAuthLinkForUser,
    });

    await expect(
      AuthService.prototype.requestPasswordReset.call(ctx, 'shared@test.com'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(issueAuthLinkForUser).not.toHaveBeenCalled();
  });
});