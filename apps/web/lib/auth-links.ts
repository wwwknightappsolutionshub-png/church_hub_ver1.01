import axios from 'axios';
import { api, setAuthTokens } from '@/lib/api';
import { applyAuthSessionFromApi } from '@/lib/apply-auth-session';
import type { LoginResult } from '@/lib/auth-login';
import { NETWORK_ERROR_FALLBACK, toUserSafeMessage } from '@/lib/user-facing-messages';

function apiMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    if (!err.response) {
      return NETWORK_ERROR_FALLBACK;
    }
    const msg = err.response.data?.message;
    if (Array.isArray(msg)) return toUserSafeMessage(msg.join(', '), fallback);
    if (typeof msg === 'string') return toUserSafeMessage(msg, fallback);
  }
  return fallback;
}

export async function requestPasswordReset(
  email: string,
  churchSlug?: string | null,
): Promise<
  | { ok: true; message: string }
  | {
      ok: false;
      message: string;
      workspaceRequired?: boolean;
      workspaces?: Array<{ slug: string; name: string }>;
    }
> {
  try {
    const res = await api.post<{ message: string }>('/auth/forgot-password', {
      email,
      ...(churchSlug?.trim() ? { churchSlug: churchSlug.trim().toLowerCase() } : {}),
    });
    return { ok: true, message: res.data.message };
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.status === 409) {
      const data = err.response.data as {
        message?: string | { message?: string; code?: string; workspaces?: Array<{ slug: string; name: string }> };
        code?: string;
        workspaces?: Array<{ slug: string; name: string }>;
      };
      const nested = typeof data.message === 'object' ? data.message : null;
      const workspaces = nested?.workspaces ?? data.workspaces;
      const code = nested?.code ?? data.code;
      if (code === 'LOGIN_WORKSPACE_REQUIRED' && workspaces?.length) {
        const msg =
          (typeof data.message === 'string' ? data.message : nested?.message) ??
          'Choose your church workspace';
        return { ok: false, message: msg, workspaceRequired: true, workspaces };
      }
    }
    return { ok: false, message: apiMessage(err, 'Could not send reset email') };
  }
}

export async function resetPasswordWithToken(
  token: string,
  newPassword: string,
): Promise<
  | { ok: true; message: string; churchSlug?: string | null; email?: string }
  | { ok: false; message: string }
> {
  try {
    const res = await api.post<{
      message: string;
      churchSlug?: string | null;
      email?: string;
    }>('/auth/reset-password', {
      token,
      newPassword,
    });
    return {
      ok: true,
      message: res.data.message,
      churchSlug: res.data.churchSlug,
      email: res.data.email,
    };
  } catch (err) {
    return { ok: false, message: apiMessage(err, 'Could not reset password') };
  }
}

export async function validatePasswordResetToken(
  token: string,
): Promise<
  | {
      ok: true;
      status: 'valid' | 'unusable';
      expiresAt?: string;
      churchSlug?: string | null;
      email?: string;
    }
  | { ok: false; message: string }
> {
  try {
    const res = await api.post<{
      status: 'valid' | 'unusable';
      expiresAt?: string;
      churchSlug?: string | null;
      email?: string;
    }>('/auth/reset-password/validate', { token });
    return {
      ok: true,
      status: res.data.status,
      expiresAt: res.data.expiresAt,
      churchSlug: res.data.churchSlug,
      email: res.data.email,
    };
  } catch (err) {
    return { ok: false, message: apiMessage(err, 'Could not validate reset link') };
  }
}

export async function resendPasswordSetupLink(
  token: string,
): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  try {
    const res = await api.post<{ message: string }>('/auth/reset-password/resend', { token });
    return { ok: true, message: res.data.message };
  } catch (err) {
    return { ok: false, message: apiMessage(err, 'Could not request a new link') };
  }
}

export async function requestPlatformMagicLink(
  email: string,
): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  try {
    const res = await api.post<{ message: string }>('/auth/platform/magic-link', { email });
    return { ok: true, message: res.data.message };
  } catch (err) {
    return { ok: false, message: apiMessage(err, 'Could not send sign-in link') };
  }
}

export async function requestMagicLink(
  email: string,
  churchSlug?: string | null,
): Promise<
  | { ok: true; message: string }
  | {
      ok: false;
      message: string;
      workspaceRequired?: boolean;
      workspaces?: Array<{ slug: string; name: string }>;
    }
> {
  try {
    const res = await api.post<{ message: string }>('/auth/magic-link', {
      email,
      ...(churchSlug?.trim() ? { churchSlug: churchSlug.trim().toLowerCase() } : {}),
    });
    return { ok: true, message: res.data.message };
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.status === 409) {
      const data = err.response.data as {
        message?: string | { message?: string; code?: string; workspaces?: Array<{ slug: string; name: string }> };
        code?: string;
        workspaces?: Array<{ slug: string; name: string }>;
      };
      const nested = typeof data.message === 'object' ? data.message : null;
      const workspaces = nested?.workspaces ?? data.workspaces;
      const code = nested?.code ?? data.code;
      if (code === 'LOGIN_WORKSPACE_REQUIRED' && workspaces?.length) {
        const msg =
          (typeof data.message === 'string' ? data.message : nested?.message) ??
          'Choose your church workspace';
        return { ok: false, message: msg, workspaceRequired: true, workspaces };
      }
    }
    return { ok: false, message: apiMessage(err, 'Could not send sign-in link') };
  }
}

export async function consumeMagicLink(token: string): Promise<LoginResult> {
  try {
    const res = await api.post<{
      accessToken?: string;
      refreshToken?: string;
      mustChangePassword?: boolean;
      requires2fa?: boolean;
      challengeId?: string;
      email?: string;
      message?: string;
    }>('/auth/magic-link/consume', { token });

    if (
      res.data.requires2fa === true &&
      typeof res.data.challengeId === 'string' &&
      typeof res.data.email === 'string'
    ) {
      return {
        ok: true,
        requires2fa: true,
        challengeId: res.data.challengeId,
        email: res.data.email,
        message: res.data.message,
      };
    }

    if (!res.data.accessToken || !res.data.refreshToken) {
      return { ok: false, message: 'Unexpected sign-in response' };
    }

    setAuthTokens(res.data.accessToken, res.data.refreshToken);
    if (res.data.mustChangePassword) {
      return { ok: true, mustChangePassword: true };
    }
    try {
      await applyAuthSessionFromApi();
    } catch {
      /* optional until /auth/me succeeds */
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, message: apiMessage(err, 'This sign-in link is invalid or has expired') };
  }
}
