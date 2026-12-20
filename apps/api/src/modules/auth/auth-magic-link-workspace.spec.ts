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
      AuthService.prototype.requestMagicLink.call(ctx, 'shared@test.com'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(issueAuthLinkForUser).not.toHaveBeenCalled();
  });

  it('issues link when exactly one active user matches email', async () => {
    const user = {
      id: 'u1',
      email: 'solo@test.com',
      phone: null,
      firstName: 'A',
      churchId: churchA.id,
      church: churchA,
    };
    const issueAuthLinkForUser = jest.fn().mockResolvedValue(undefined);
    const ctx = authLinkCtx({
      prisma: {
        user: {
          findMany: jest.fn().mockResolvedValue([user]),
        },
      },
      issueAuthLinkForUser,
    });

    const res = await AuthService.prototype.requestMagicLink.call(ctx, 'solo@test.com');
    expect(res.message).toMatch(/sent a link/i);
    expect(issueAuthLinkForUser).toHaveBeenCalledWith(user, expect.anything());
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