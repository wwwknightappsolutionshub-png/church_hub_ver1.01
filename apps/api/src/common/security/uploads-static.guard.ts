import type { Request, Response, NextFunction } from 'express';
import {
  requireSignedUploadsInProduction,
  uploadRequestAllowed,
  uploadSigningSecretFromEnv,
} from './upload-url-signing.util';

/** Reject traversal; enforce signed URL or bearer JWT for protected upload trees. */
export function uploadsStaticGuard(req: Request, res: Response, next: NextFunction) {
  const raw = req.path ?? '';
  const normalized = raw.replace(/\\/g, '/');
  if (
    normalized.includes('..') ||
    normalized.includes('\0') ||
    /%2e%2e/i.test(normalized)
  ) {
    res.status(400).end();
    return;
  }

  const secret = uploadSigningSecretFromEnv();
  const requireSigned = requireSignedUploadsInProduction();
  if (uploadRequestAllowed(req, normalized, secret, requireSigned)) {
    next();
    return;
  }
  res.status(403).end();
}