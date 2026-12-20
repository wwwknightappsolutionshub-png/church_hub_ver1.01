import { createHmac, timingSafeEqual } from 'crypto';
import type { Request } from 'express';

const PUBLIC_UPLOAD_PATH =
  /^\/churches\/[0-9a-f-]{36}\/(logo|landing)\//i;

const PROTECTED_UPLOAD_PATH =
  /^\/(sermons|cells|departments|profiles|members)\//i;

export function isPublicUploadRelativePath(relativePath: string): boolean {
  const p = `/${relativePath.replace(/^\/+/, '')}`;
  return PUBLIC_UPLOAD_PATH.test(p);
}

export function isProtectedUploadRelativePath(relativePath: string): boolean {
  const p = `/${relativePath.replace(/^\/+/, '')}`;
  if (PUBLIC_UPLOAD_PATH.test(p)) return false;
  return PROTECTED_UPLOAD_PATH.test(p);
}

export function parseUploadRelativePath(
  value: string,
  publicBase?: string,
): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const base = publicBase?.replace(/\/$/, '') ?? '';
  let pathPart = trimmed;
  if (base && trimmed.startsWith(base)) {
    pathPart = trimmed.slice(base.length);
  } else {
    const marker = '/api/v1/uploads/';
    const idx = trimmed.indexOf(marker);
    if (idx >= 0) {
      pathPart = trimmed.slice(idx + marker.length);
    }
  }
  const withoutQuery = pathPart.split('?')[0] ?? '';
  const rel = withoutQuery.replace(/^\/+/, '').replace(/\\/g, '/');
  if (!rel || rel.includes('..') || rel.includes('\0')) return null;
  return rel;
}

export function uploadSigningSecretFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const dedicated = env.UPLOAD_URL_SIGNING_SECRET?.trim();
  if (dedicated && dedicated.length >= 32) return dedicated;
  const isProd = (env.NODE_ENV ?? '').toLowerCase() === 'production';
  const jwt = env.JWT_ACCESS_SECRET?.trim();
  if (!isProd && jwt && jwt.length >= 32) return jwt;
  if (!isProd) return 'church-hub-upload-signing-dev-only-32';
  return null;
}

export function requireSignedUploadsInProduction(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.NODE_ENV ?? '').toLowerCase() === 'production';
}

function hmacSig(secret: string, relativePath: string, exp: number): string {
  const payload = `${relativePath}\n${exp}`;
  return createHmac('sha256', secret).update(payload, 'utf8').digest('base64url');
}

export function signUploadRelativePath(
  relativePath: string,
  secret: string,
  ttlSeconds = 86_400,
): { exp: number; sig: string } {
  const rel = relativePath.replace(/^\/+/, '').replace(/\\/g, '/');
  const exp = Math.floor(Date.now() / 1000) + Math.max(60, ttlSeconds);
  return { exp, sig: hmacSig(secret, rel, exp) };
}

export function buildSignedUploadQuery(
  relativePath: string,
  secret: string,
  ttlSeconds?: number,
): string {
  const { exp, sig } = signUploadRelativePath(relativePath, secret, ttlSeconds);
  return `e=${exp}&s=${encodeURIComponent(sig)}`;
}

export function appendSignedUploadQuery(url: string, secret: string, ttlSeconds?: number): string {
  const rel = parseUploadRelativePath(url);
  if (!rel) return url;
  if (isPublicUploadRelativePath(rel)) return url.split('?')[0] ?? url;
  if (!isProtectedUploadRelativePath(rel)) return url;
  const base = url.split('?')[0] ?? url;
  const q = buildSignedUploadQuery(rel, secret, ttlSeconds);
  return `${base}?${q}`;
}

export function verifyUploadQuerySignature(
  relativePath: string,
  query: Record<string, unknown>,
  secret: string,
): boolean {
  const rel = relativePath.replace(/^\/+/, '').replace(/\\/g, '/');
  const expRaw = query.e ?? query.exp;
  const sigRaw = query.s ?? query.sig;
  if (typeof expRaw !== 'string' || typeof sigRaw !== 'string') return false;
  const exp = Number.parseInt(expRaw, 10);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = hmacSig(secret, rel, exp);
  try {
    const a = Buffer.from(expected);
    const b = Buffer.from(decodeURIComponent(sigRaw));
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function uploadRequestAllowed(
  req: Request,
  normalizedPath: string,
  secret: string | null,
  requireSigned: boolean,
): boolean {
  const rel = normalizedPath.replace(/^\/+/, '');
  if (isPublicUploadRelativePath(rel)) return true;
  if (!isProtectedUploadRelativePath(rel)) return !requireSigned;
  if (!requireSigned) return true;
  if (!secret) return false;
  const query = (req.query ?? {}) as Record<string, unknown>;
  return verifyUploadQuerySignature(rel, query, secret);
}