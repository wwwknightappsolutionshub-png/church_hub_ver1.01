import { createHash } from 'crypto';

export function mapRevisionDigest(parts: string[]): string {
  const payload = parts.filter(Boolean).sort().join('\n');
  return createHash('sha256').update(payload).digest('hex').slice(0, 16);
}