import { describe, expect, it } from 'vitest';
import {
  authGateView,
  classifyLoginErrorMessage,
  isInfrastructureLeak,
  toUserSafeMessage,
} from './user-facing-messages';

describe('user-facing-messages', () => {
  it('flags infrastructure leaks', () => {
    expect(
      isInfrastructureLeak(
        'Cannot reach the API on port 4000. Run: pnpm --filter @church-hub/api dev',
      ),
    ).toBe(true);
  });

  it('sanitizes leaky login errors', () => {
    const safe = toUserSafeMessage(
      'Restart the Church API on port 4000',
      'fallback copy',
    );
    expect(safe).toBe('fallback copy');
    expect(safe).not.toMatch(/4000|pnpm/i);
  });

  it('keeps safe credential feedback', () => {
    expect(toUserSafeMessage('Invalid email or password', 'fallback')).toBe(
      'Invalid email or password',
    );
  });

  it('maps network errors to service_unavailable gate copy', () => {
    const scenario = classifyLoginErrorMessage(
      'We could not reach Church Hub just now. Please check your connection and try again.',
    );
    expect(scenario).toBe('service_unavailable');
    expect(authGateView(scenario).body).not.toMatch(/port|api|pnpm/i);
  });
});