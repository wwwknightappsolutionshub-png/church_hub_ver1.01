import { describe, expect, it } from 'vitest';
import { AxiosError } from 'axios';
import { apiErrorMessage, formatAxiosUserError } from './api-errors';

describe('api-errors', () => {
  it('never returns port 4000 style copy from network errors', () => {
    const err = new AxiosError('Network Error');
    expect(apiErrorMessage(err, 'Fallback')).not.toMatch(/4000|pnpm/i);
    expect(formatAxiosUserError(err, { fallback: 'Fallback' })).not.toMatch(/4000|pnpm/i);
  });

  it('sanitizes leaky API message bodies', () => {
    const err = new AxiosError('Bad', undefined, undefined, undefined, {
      status: 502,
      data: { message: 'Restart API on port 4000' },
      statusText: 'Bad Gateway',
      headers: {},
      config: {} as never,
    });
    const msg = apiErrorMessage(err, 'Safe fallback');
    expect(msg).toBe('Safe fallback');
  });
});