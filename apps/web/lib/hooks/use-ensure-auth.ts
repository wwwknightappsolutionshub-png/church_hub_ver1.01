'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import {
  hasAuthToken,
  isLogin2faChallenge,
  isLoginSuccess,
} from '@/lib/auth-login';
import { loginWithDemoCredentials } from '@/lib/auth-login-demo';
import { api, clearAuthTokens } from '@/lib/api';
import { clearSignInPrefillHints } from '@/lib/public-api';
import {
  authGateView,
  classifyLoginErrorMessage,
  type AuthGateScenario,
  type AuthGateView,
} from '@/lib/user-facing-messages';

export { hasAuthToken } from '@/lib/auth-login';

const demoModeEnabled = () => process.env.NEXT_PUBLIC_DEMO_MODE !== 'false';

export function useEnsureAuth() {
  const [ready, setReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [gate, setGate] = useState<AuthGateView | null>(null);
  const runIdRef = useRef(0);

  const runAuth = useCallback(async () => {
    const runId = ++runIdRef.current;
    const isStale = () => runIdRef.current !== runId;

    setReady(false);
    setGate(null);

    const showGate = (scenario: AuthGateScenario, detail?: string | null) => {
      setGate(authGateView(scenario, detail));
      setAuthenticated(false);
      setReady(true);
    };

    try {
      if (hasAuthToken()) {
        const session = await verifySession();
        if (isStale()) return;
        if (session === 'valid') {
          setAuthenticated(true);
          setGate(null);
          setReady(true);
          return;
        }
        if (session === 'unreachable') {
          showGate('service_unavailable');
          return;
        }
      }

      if (demoModeEnabled()) {
        const result = await loginWithDemoCredentials();
        if (isStale()) return;
        if (isLoginSuccess(result) && hasAuthToken()) {
          setAuthenticated(true);
          setGate(null);
          setReady(true);
          return;
        }
        if (isLogin2faChallenge(result)) {
          showGate(
            'two_factor',
            'Complete sign-in with the verification code sent to your email, then return to this page.',
          );
          return;
        }
        if (!result.ok) {
          const scenario = classifyLoginErrorMessage(result.message);
          showGate(scenario, result.message);
          return;
        }
      } else {
        showGate(hasAuthToken() ? 'session_expired' : 'sign_in_required');
        return;
      }

      if (isStale()) return;
      showGate('sign_in_required');
    } catch {
      if (isStale()) return;
      showGate('session_check_failed');
    }
  }, []);

  useEffect(() => {
    void runAuth();
  }, [runAuth]);

  return { ready, authenticated, gate, retry: runAuth };
}

export function logout() {
  clearAuthTokens();
  clearSignInPrefillHints();
}

export type SessionVerifyResult = 'valid' | 'invalid' | 'unreachable';

export async function verifySession(): Promise<SessionVerifyResult> {
  if (!hasAuthToken()) return 'invalid';
  try {
    await api.get('/auth/me', { timeout: 8_000 });
    return 'valid';
  } catch (err) {
    if (axios.isAxiosError(err)) {
      if (!err.response) {
        return 'unreachable';
      }
      if (err.response.status === 401 || err.response.status === 403) {
        logout();
        return 'invalid';
      }
      // Transient 429/5xx — keep token; caller may still render with retry.
      return 'valid';
    }
    logout();
    return 'invalid';
  }
}