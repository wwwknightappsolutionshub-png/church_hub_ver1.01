import { ConfigService } from '@nestjs/config';

export function resolveWelcomeGateJwtSecret(config: ConfigService): string {
  const dedicated = config.get<string>('WELCOME_GATE_JWT_SECRET')?.trim();
  if (dedicated && dedicated.length >= 32) {
    return dedicated;
  }
  const nodeEnv = (config.get<string>('NODE_ENV') ?? process.env.NODE_ENV ?? 'development')
    .toLowerCase()
    .trim();
  if (nodeEnv === 'production') {
    throw new Error(
      'WELCOME_GATE_JWT_SECRET must be set to at least 32 characters in production (do not reuse JWT_ACCESS_SECRET)',
    );
  }
  return config.getOrThrow<string>('JWT_ACCESS_SECRET');
}