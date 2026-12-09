import { CONTACT_IDENTITY_EXISTS_MESSAGE } from '@church-hub/shared-types';

export function apiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'response' in err) {
    const data = (err as {
      response?: {
        data?: { message?: string | string[] | Record<string, unknown>; error?: string };
      };
    }).response?.data;
    if (data?.error === 'ContactIdentityExists') {
      return CONTACT_IDENTITY_EXISTS_MESSAGE;
    }
    const msg = data?.message;
    if (typeof msg === 'string') return msg;
    if (msg && typeof msg === 'object' && 'message' in msg && typeof msg.message === 'string') {
      return msg.message;
    }
    if (Array.isArray(msg) && msg.length) return msg.join(', ');
  }
  return fallback;
}
