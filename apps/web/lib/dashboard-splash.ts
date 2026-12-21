const SKIP_DASHBOARD_SPLASH_KEY = 'churchHub.skipDashboardSplash';

/** Skip branded dashboard splash immediately after sign-in (still show on cold open / refresh). */
export function markSkipDashboardSplash(): void {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(SKIP_DASHBOARD_SPLASH_KEY, '1');
}

export function consumeSkipDashboardSplash(): boolean {
  if (typeof window === 'undefined') return false;
  const flag = sessionStorage.getItem(SKIP_DASHBOARD_SPLASH_KEY);
  if (flag) sessionStorage.removeItem(SKIP_DASHBOARD_SPLASH_KEY);
  return flag === '1';
}