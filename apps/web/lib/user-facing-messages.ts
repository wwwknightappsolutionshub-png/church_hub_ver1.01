/**
 * User-visible copy only — never ports, stack traces, CLI commands, or route names.
 */

export type AuthGateScenario =
  | 'sign_in_required'
  | 'session_expired'
  | 'service_unavailable'
  | 'session_check_failed'
  | 'two_factor'
  | 'sign_in_feedback';

export type AuthGateView = {
  title: string;
  body: string;
  showRetry: boolean;
};

const LEAK_PATTERN =
  /port\s*\d+|pnpm\b|postgres|cannot reach|church\s*api|restart the api|api restart|NEXT_PUBLIC_|\/api\/|ECONNREFUSED|apps\/api|prisma|nest\b|localhost:\d+|npx\b|migrate deploy|routes load|api server|terminal logs|ensure the api is running|ensure it is running|database migrations|profile-avatar|\/youth\/|apps\/web/i;

export function isInfrastructureLeak(message: string): boolean {
  return LEAK_PATTERN.test(message);
}

/** Map API/login errors to safe, ministry-friendly text. */
export function toUserSafeMessage(
  message: string | null | undefined,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (!message?.trim()) return fallback;
  const trimmed = message.trim();
  if (isInfrastructureLeak(trimmed)) return fallback;
  return trimmed;
}

export function classifyLoginErrorMessage(message: string): AuthGateScenario {
  const lower = message.toLowerCase();
  if (
    isInfrastructureLeak(message) ||
    /network|timeout|unavailable|try again shortly|could not reach church hub/i.test(message)
  ) {
    return 'service_unavailable';
  }
  if (lower.includes('verification') || lower.includes('2fa') || lower.includes('code')) {
    return 'two_factor';
  }
  return 'sign_in_feedback';
}

export function authGateView(
  scenario: AuthGateScenario,
  detail?: string | null,
): AuthGateView {
  switch (scenario) {
    case 'session_expired':
      return {
        title: 'Welcome back',
        body: 'Your session rested for your security. Sign in again to return to follow-up, members, prayer, and the rest of your church workspace.',
        showRetry: false,
      };
    case 'service_unavailable':
      return {
        title: 'We will be right with you',
        body: 'Church Hub is momentarily unreachable — perhaps a brief connection wobble or scheduled care. Your ministry records stay safe. Try again in a moment, or sign in when your signal is steady.',
        showRetry: true,
      };
    case 'session_check_failed':
      return {
        title: 'Let us try that again',
        body: 'We could not refresh your workspace just now. That often clears with a quick retry or a fresh sign-in.',
        showRetry: true,
      };
    case 'two_factor':
      return {
        title: 'One more step',
        body:
          toUserSafeMessage(
            detail,
            'Open the verification code we emailed you, finish sign-in, then come back — your dashboard will be waiting.',
          ),
        showRetry: true,
      };
    case 'sign_in_feedback':
      return {
        title: 'Sign in to continue',
        body: toUserSafeMessage(
          detail,
          'Use your church email and password to open the workspace your team trusts for everyday ministry.',
        ),
        showRetry: false,
      };
    case 'sign_in_required':
    default:
      return {
        title: 'Your ministry desk is ready',
        body: 'Sign in with your church account to see live people, prayer, outreach, and care — one calm place for the work you already do together.',
        showRetry: false,
      };
  }
}

export const SERVICE_UNAVAILABLE_BANNER =
  'Church Hub is taking a short breather. Your information stays protected — please try again in a moment.';

export const NETWORK_ERROR_FALLBACK =
  'We could not reach Church Hub just now. Please check your connection and try again.';

/** Module or route temporarily missing or offline — no stack or deploy hints. */
export const FEATURE_PAUSED =
  'This part of Church Hub is taking a short pause. Your records stay protected — please try again in a moment.';

export const SERVER_BUSY =
  'Church Hub is busy for a moment. Please try again shortly — your ministry data stays safe.';

export const UPLOAD_UNAVAILABLE =
  'We could not upload that file just now. Please try again in a moment — nothing was lost on your device.';

export const SESSION_ENDED = 'Your session has ended. Sign in again to continue.';