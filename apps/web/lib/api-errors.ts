import { CONTACT_IDENTITY_EXISTS_MESSAGE } from '@church-hub/shared-types';
import axios, { type AxiosError } from 'axios';
import {
  FEATURE_PAUSED,
  NETWORK_ERROR_FALLBACK,
  SERVER_BUSY,
  SESSION_ENDED,
  toUserSafeMessage,
} from '@/lib/user-facing-messages';

function extractApiMessage(err: AxiosError): string | null {
  const data = err.response?.data;
  if (!data || typeof data !== 'object') return null;
  const body = data as {
    message?: string | string[] | Record<string, unknown>;
    error?: string;
  };
  if (body.error === 'ContactIdentityExists') {
    return CONTACT_IDENTITY_EXISTS_MESSAGE;
  }
  const msg = body.message;
  if (typeof msg === 'string') return msg;
  if (msg && typeof msg === 'object' && 'message' in msg && typeof msg.message === 'string') {
    return msg.message;
  }
  if (Array.isArray(msg) && msg.length) return msg.join(', ');
  return null;
}

export type AxiosUserErrorOptions = {
  fallback: string;
  unauthorized?: string;
  forbidden?: string;
  notFound?: string;
  serverError?: string;
};

/** Status-aware axios errors with ministry-safe copy (no ports, CLI, or route names). */
export function formatAxiosUserError(
  err: AxiosError | null | undefined,
  options: AxiosUserErrorOptions,
): string {
  if (!err) return options.fallback;
  if (!err.response) return NETWORK_ERROR_FALLBACK;
  const status = err.response.status;
  if (status === 401) return options.unauthorized ?? SESSION_ENDED;
  if (status === 403) {
    return toUserSafeMessage(extractApiMessage(err), options.forbidden ?? options.fallback);
  }
  if (status === 404) return options.notFound ?? FEATURE_PAUSED;
  if (status >= 500) return options.serverError ?? SERVER_BUSY;
  return toUserSafeMessage(extractApiMessage(err), options.fallback);
}

export function apiErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    if (!err.response) return NETWORK_ERROR_FALLBACK;
    const raw = extractApiMessage(err);
    if (raw === CONTACT_IDENTITY_EXISTS_MESSAGE) return raw;
    if (err.response.status === 404) {
      return toUserSafeMessage(raw, FEATURE_PAUSED);
    }
    return toUserSafeMessage(raw, fallback);
  }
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
    if (typeof msg === 'string') return toUserSafeMessage(msg, fallback);
    if (msg && typeof msg === 'object' && 'message' in msg && typeof msg.message === 'string') {
      return toUserSafeMessage(msg.message, fallback);
    }
    if (Array.isArray(msg) && msg.length) return toUserSafeMessage(msg.join(', '), fallback);
  }
  return fallback;
}