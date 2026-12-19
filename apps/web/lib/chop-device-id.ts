const STORAGE_KEY = 'church_hub_chop_device_id';
const COOKIE_KEY = 'chop_did';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 400;

function webCrypto(): Crypto | undefined {
  if (typeof globalThis === 'undefined') return undefined;
  return globalThis.crypto;
}

function randomId(): string {
  const c = webCrypto();
  if (c?.randomUUID) {
    return c.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return `chop-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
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