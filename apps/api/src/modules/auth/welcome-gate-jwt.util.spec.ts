import { ConfigService } from '@nestjs/config';
import { resolveWelcomeGateJwtSecret } from './welcome-gate-jwt.util';

describe('resolveWelcomeGateJwtSecret', () => {
  it('uses WELCOME_GATE_JWT_SECRET when set', () => {
    const config = {
      get: (key: string) =>
        key === 'WELCOME_GATE_JWT_SECRET'
          ? 'welcome-gate-dedicated-secret-min-32-chars'
          : undefined,
      getOrThrow: () => 'access-secret-should-not-be-used',
    } as unknown as ConfigService;
    expect(resolveWelcomeGateJwtSecret(config)).toBe(
      'welcome-gate-dedicated-secret-min-32-chars',
    );
  });

  it('requires dedicated secret in production', () => {
    const config = {
      get: (key: string) => {
        if (key === 'NODE_ENV') return 'production';
        if (key === 'JWT_ACCESS_SECRET') return 'jwt-access-secret-min-32-characters-long';
        return undefined;
      },
      getOrThrow: (key: string) => {
        if (key === 'JWT_ACCESS_SECRET') return 'jwt-access-secret-min-32-characters-long';
        throw new Error(key);
      },
    } as unknown as ConfigService;
    expect(() => resolveWelcomeGateJwtSecret(config)).toThrow(/WELCOME_GATE_JWT_SECRET/);
  });
});