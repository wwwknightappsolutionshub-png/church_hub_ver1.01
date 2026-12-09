import { createHmac } from 'node:crypto';

/** Server pepper — required in production (see env.validation). */
export function resolveChopDevicePepper(): string {
  const pepper = process.env.CHOP_DEVICE_HASH_SECRET?.trim();
  const isProd = (process.env.NODE_ENV ?? '').toLowerCase() === 'production';
  if (isProd && !pepper) {
    throw new Error('CHOP_DEVICE_HASH_SECRET is required in production');
  }
  return pepper ?? 'dev-chop-device-pepper-not-for-production';
}

export function hashChopDeviceKey(churchId: string, deviceKey: string): string {
  const trimmed = deviceKey.trim();
  if (!trimmed) {
    throw new Error('deviceKey required');
  }
  const pepper = resolveChopDevicePepper();
  return createHmac('sha256', pepper).update(`${churchId}:${trimmed}`, 'utf8').digest('hex');
}