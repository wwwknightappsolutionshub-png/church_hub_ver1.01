const STORAGE_KEY = 'church_hub_chop_device_id';
const COOKIE_KEY = 'chop_did';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 400;

function randomId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `chop-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function readCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${COOKIE_KEY}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function writeCookie(value: string) {
  if (typeof document === 'undefined') return;
  document.cookie = `${COOKIE_KEY}=${encodeURIComponent(value)}; path=/; max-age=${COOKIE_MAX_AGE}; SameSite=Lax`;
}

/** Stable device key for CHOP pool rate limits (local storage + cookie). */
export function getChopDeviceKey(): string {
  if (typeof window === 'undefined') return 'ssr-placeholder-not-used';

  let id = window.localStorage.getItem(STORAGE_KEY) ?? readCookie();
  if (!id) {
    id = randomId();
  }
  window.localStorage.setItem(STORAGE_KEY, id);
  writeCookie(id);
  return id;
}