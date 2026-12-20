import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const AUTH_NO_STORE_PATHS = new Set([
  '/shortpush',
  '/opspush',
  '/comein',
  '/thanksforhelp',
  '/letsnotforget',
  '/sw.js',
]);

function isAuthShell(path: string): boolean {
  return AUTH_NO_STORE_PATHS.has(path) || path.startsWith('/shortpush/');
}

/** Auth shells must never be cached (stale chunk hashes break login after deploy). */
export function middleware(request: NextRequest) {
  let path = request.nextUrl.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const lower = path.toLowerCase();
  if (
    lower.includes('/.') ||
    lower.includes('%2e') ||
    lower === '/.env' ||
    lower.startsWith('/.env.') ||
    lower.includes('/.git')
  ) {
    return new NextResponse(null, { status: 404 });
  }

  const response = NextResponse.next();
  if (!isAuthShell(path)) {
    return response;
  }
  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  response.headers.set('Pragma', 'no-cache');
  // Bearer tokens in ?token= must not leak via Referer to third parties.
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.delete('CDN-Cache-Control');
  return response;
}

export const config = {
  matcher: [
    '/shortpush',
    '/shortpush/swift',
    '/opspush',
    '/comein',
    '/thanksforhelp',
    '/letsnotforget',
    '/sw.js',
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};