import { UnauthorizedException } from '@nestjs/common';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy workspace binding', () => {
  const tenantRoles = (churchId: string) => ({
    isActive: true,
    churchId,
    roles: [{ role: { name: 'ADMIN', scope: 'TENANT' } }],
  });

  const platformRoles = () => ({
    isActive: true,
    churchId: null,
    roles: [{ role: { name: 'PLATFORM_ADMIN', scope: 'PLATFORM' } }],
  });

  const prisma = {
    refreshToken: { findUnique: jest.fn() },
    user: { findUnique: jest.fn() },
  };

  const strategy = new JwtStrategy({ getOrThrow: () => 'secret' } as never, prisma as never);

  const future = new Date(Date.now() + 60_000);

  beforeEach(() => {
    jest.clearAllMocks();
    strategy.invalidateActiveCache('user-1');
    prisma.refreshToken.findUnique.mockResolvedValue({
      userId: 'user-1',
      revokedAt: null,
      expiresAt: future,
    });
  });

  it('rejects access tokens whose churchId does not match the user row', async () => {
    prisma.user.findUnique.mockResolvedValue(tenantRoles('church-real'));

    await expect(
      strategy.validate({
        sub: 'user-1',
        churchId: 'church-forged',
        email: 'u@test',
        sid: 'session-1',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts tokens when churchId matches the user row', async () => {
    prisma.user.findUnique.mockResolvedValue(tenantRoles('church-real'));

    await expect(
      strategy.validate({
        sub: 'user-1',
        churchId: 'church-real',
        email: 'u@test',
        sid: 'session-1',
      }),
    ).resolves.toMatchObject({ userId: 'user-1', churchId: 'church-real' });
  });

  it('rejects tenant tokens with no churchId', async () => {
    prisma.user.findUnique.mockResolvedValue(tenantRoles('church-real'));

    await expect(
      strategy.validate({
        sub: 'user-1',
        churchId: null,
        email: 'u@test',
        sid: 'session-1',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects platform admin tokens that carry a churchId', async () => {
    prisma.user.findUnique.mockResolvedValue(platformRoles());

    await expect(
      strategy.validate({
        sub: 'user-1',
        churchId: 'church-forged',
        email: 'ops@test',
        sid: 'session-1',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts platform operator tokens with null churchId', async () => {
    prisma.user.findUnique.mockResolvedValue(platformRoles());

    await expect(
      strategy.validate({
        sub: 'user-1',
        churchId: null,
        email: 'ops@test',
        sid: 'session-1',
      }),
    ).resolves.toMatchObject({ userId: 'user-1', churchId: null });
  });
});