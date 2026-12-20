/** Obscured web routes + API auth paths (single source of truth). */
export const APP_PATHS = {
  signIn: '/shortpush',
  platformSignIn: '/opspush',
  magicSignIn: '/shortpush/swift',
  register: '/comein',
  forgotPassword: '/thanksforhelp',
  resetPassword: '/letsnotforget',
  platformRoot: '/dashboard/ops',
  dashboardLegacyAdmin: '/dashboard/shortpush',
  churchReports: '/dashboard/church-reports',
} as const;

export const AUTH_API_PATHS = {
  login: '/auth/shortpush',
  login2fa: '/auth/shortpush/2fa',
} as const;

export const COMMUNICATIONS_API_PATHS = {
  churchReports: '/communications/church-reports',
  churchReportsReply: '/communications/church-reports/reply',
} as const;

export function signInUrl(origin: string, query?: Record<string, string>): string {
  const base = origin.replace(/\/$/, '');
  const path = APP_PATHS.signIn;
  if (!query || !Object.keys(query).length) return `${base}${path}`;
  const qs = Object.entries(query)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return `${base}${path}?${qs}`;
}

export function resetPasswordUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, '')}${APP_PATHS.resetPassword}?token=${encodeURIComponent(token)}`;
}

export function magicConsumeUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, '')}${APP_PATHS.magicSignIn}?token=${encodeURIComponent(token)}`;
}