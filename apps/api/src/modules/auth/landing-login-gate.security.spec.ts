import { LandingLoginGateService } from './landing-login-gate.service';

describe('LandingLoginGateService probe anti-enumeration', () => {
  const jwt = {
    signAsync: jest.fn().mockResolvedValue('signed-token'),
    verifyAsync: jest.fn(),
  };

  function makeService(user: { id: string; churchId: string } | null) {
    return new LandingLoginGateService(
      {
        user: {
          findFirst: jest.fn().mockResolvedValue(user),
        },
        church: { findFirst: jest.fn() },
      } as never,
      { get: jest.fn(), del: jest.fn(), increment: jest.fn(), set: jest.fn() } as never,
      { assertGlobalIpAllowed: jest.fn(), recordFailure: jest.fn() } as never,
      jwt as never,
      {
        get: jest.fn((key: string) => {
          if (key === 'NODE_ENV') return 'test';
          if (key === 'JWT_ACCESS_SECRET') return 'test-access-secret-min-32-characters-long';
          if (key === 'WELCOME_GATE_JWT_SECRET') return 'welcome-gate-secret-min-32-characters!!';
          return undefined;
        }),
        getOrThrow: jest.fn((key: string) => {
          if (key === 'JWT_ACCESS_SECRET') return 'test-access-secret-min-32-characters-long';
          throw new Error(key);
        }),
      } as never,
    );
  }

  it('returns a gate token for unknown emails (decoy) with allowed semantics via token', async () => {
    const svc = makeService(null);
    const result = await svc.probeWelcomeBack('nobody@test.com', '1.2.3.4');
    expect(result.gateToken).toBe('signed-token');
    expect(jwt.signAsync).toHaveBeenCalled();
  });

  it('returns a gate token when user exists', async () => {
    jwt.signAsync.mockClear();
    const svc = makeService({ id: 'u1', churchId: 'c1' });
    const result = await svc.probeWelcomeBack('member@test.com', '1.2.3.4');
    expect(result.gateToken).toBe('signed-token');
    const payload = jwt.signAsync.mock.calls[0]?.[0] as { email?: string };
    expect(payload.email).toBe('member@test.com');
  });
});