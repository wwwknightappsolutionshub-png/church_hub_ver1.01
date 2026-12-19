import axios from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** Unauthenticated API calls (with credentials for welcome-back cookies). */
export const publicApi = axios.create({
  baseURL: `${API_URL}/api/v1`,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15_000,
  withCredentials: true,
});

const WELCOME_GATE_STORAGE = 'ch_welcome_gate_client';
const GATE_MS = 12 * 60 * 60 * 1000;

export function storeWelcomeGateClient(email: string, churchSlug?: string | null) {
  if (typeof window === 'undefined') return;
  const normalized = email.trim().toLowerCase();
  const slug = churchSlug?.trim() || undefined;
  sessionStorage.setItem(
    WELCOME_GATE_STORAGE,
    JSON.stringify({ email: normalized, churchSlug: slug, until: Date.now() + GATE_MS }),
  );
}

export function readWelcomeGateClient(): { email: string; churchSlug: string | null } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(WELCOME_GATE_STORAGE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      email?: string;
      churchSlug?: string;
      until?: number;
    };
    if (!parsed.email || !parsed.until || parsed.until < Date.now()) {
      sessionStorage.removeItem(WELCOME_GATE_STORAGE);
      return null;
    }
    return {
      email: parsed.email,
      churchSlug: parsed.churchSlug?.trim() || null,
    };
  } catch {
    return null;
  }
}