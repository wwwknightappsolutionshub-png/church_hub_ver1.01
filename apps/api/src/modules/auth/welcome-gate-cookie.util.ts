import type { CookieOptions, Response } from 'express';
import { WELCOME_GATE_COOKIE } from './landing-login-gate.service';

const WELCOME_GATE_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export function welcomeGateCookieOptions(): CookieOptions {
  const isProd = (process.env.NODE_ENV ?? '').toLowerCase() === 'production';
  const cookieDomain = process.env.WELCOME_GATE_COOKIE_DOMAIN?.trim();
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    ...(cookieDomain ? { domain: cookieDomain } : {}),
  };
}

export function setWelcomeGateCookie(res: Response, token: string): void {
  res.cookie(WELCOME_GATE_COOKIE, token, {
    ...welcomeGateCookieOptions(),
    maxAge: WELCOME_GATE_MAX_AGE_MS,
  });
}

export function clearWelcomeGateCookie(res: Response): void {
  res.clearCookie(WELCOME_GATE_COOKIE, welcomeGateCookieOptions());
}