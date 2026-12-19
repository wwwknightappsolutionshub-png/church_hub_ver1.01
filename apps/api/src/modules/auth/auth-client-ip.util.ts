import type { Request } from 'express';

/**
 * Client IP for rate limiting.
 * Use Express `req.ip` only (honours `trust proxy`) — never trust raw X-Forwarded-For in app code.
 */
export function clientIpFromRequest(req: Request): string {
  const ip = req.ip?.trim();
  if (ip) return ip;
  const socket = req.socket?.remoteAddress?.trim();
  return socket || 'unknown';
}