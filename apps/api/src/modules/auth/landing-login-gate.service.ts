import { createHash } from 'crypto';
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { RedisCacheService } from '../../common/cache/redis-cache.service';
import { PrismaService } from '../../prisma/prisma.module';
import { AuthAccessLimitService } from './auth-access-limit.service';
import { resolveChurchIdForSlug } from './auth-church-slug.util';

const FAILS_BEFORE_LOCK = 3;
const LOCK_12H_SEC = 12 * 60 * 60;
const LOCK_3D_SEC = 3 * 24 * 60 * 60;
const GATE_TTL_SEC = 12 * 60 * 60;
export const WELCOME_GATE_COOKIE = 'ch_welcome_gate';

export type WelcomeGatePayload = {
  email: string;
  typ: 'welcome_gate';
  churchId?: string | null;
};

@Injectable()
export class LandingLoginGateService {
  private readonly logger = new Logger(LandingLoginGateService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: RedisCacheService,
    private readonly accessLimit: AuthAccessLimitService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async probeWelcomeBack(
    email: string,
    clientIp: string | undefined,
    honeypot?: string,
    churchSlug?: string,
  ): Promise<{ allowed: boolean; gateToken?: string }> {
    const ip = (clientIp ?? '').trim() || 'unknown';
    await this.accessLimit.assertGlobalIpAllowed(ip);
    const emailKey = email.trim().toLowerCase();
    await this.assertEmailLandingLock(emailKey);

    const churchId = await resolveChurchIdForSlug(this.prisma, churchSlug);
    const user = await this.prisma.user.findFirst({
      where: {
        email: { equals: emailKey, mode: 'insensitive' },
        isActive: true,
        ...(churchId ? { churchId } : {}),
      },
      select: { id: true, churchId: true },
    });

    if (honeypot?.trim()) {
      this.logger.warn('Welcome-back honeypot filled');
      if (!user) {
        await this.recordProbeFailure(emailKey, ip);
      } else if (ip !== 'unknown') {
        await this.accessLimit.recordFailure(ip, 'welcome-back-probe', emailKey);
      }
      return { allowed: false };
    }

    if (user) {
      await this.clearProbeFailures(emailKey, ip);
      const gateToken = await this.signGateToken(emailKey, user.churchId ?? churchId ?? null);
      return { allowed: true, gateToken };
    }

    await this.recordProbeFailure(emailKey, ip);
    return { allowed: false };
  }

  async readGateFromToken(
    token: string | undefined,
  ): Promise<{ email: string; churchSlug: string | null } | null> {
    if (!token?.trim()) return null;
    try {
      const payload = await this.jwt.verifyAsync<WelcomeGatePayload>(token, {
        secret: this.config.getOrThrow('JWT_ACCESS_SECRET'),
      });
      if (payload.typ !== 'welcome_gate' || !payload.email?.trim()) return null;
      const email = payload.email.trim().toLowerCase();
      let churchSlug: string | null = null;
      if (payload.churchId) {
        const church = await this.prisma.church.findFirst({
          where: { id: payload.churchId, isActive: true },
          select: { slug: true },
        });
        churchSlug = church?.slug ?? null;
      }
      return { email, churchSlug };
    } catch {
      return null;
    }
  }

  private async signGateToken(emailKey: string, churchId: string | null): Promise<string> {
    return this.jwt.signAsync(
      { email: emailKey, typ: 'welcome_gate', churchId } satisfies WelcomeGatePayload,
      {
        secret: this.config.getOrThrow('JWT_ACCESS_SECRET'),
        expiresIn: GATE_TTL_SEC,
      },
    );
  }

  private async assertEmailLandingLock(emailKey: string): Promise<void> {
    const locked = await this.cache.get<{ until: number }>(`landing:lock:email:${emailKey}`);
    if (locked && locked.until > Date.now()) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Too many attempts. Try again later.',
          code: 'WELCOME_BACK_LOCKED',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async recordProbeFailure(emailKey: string, ip: string): Promise<void> {
    if (ip !== 'unknown') {
      await this.accessLimit.recordFailure(ip, 'welcome-back-probe', emailKey);
      await this.rememberFailingIp(emailKey, ip);
    }

    const windowSec = 24 * 60 * 60;
    const pairFails = await this.cache.increment(`landing:fail:${emailKey}:${ip}`, windowSec);
    const emailFails = await this.cache.increment(`landing:fail:email:${emailKey}`, windowSec);

    if (pairFails < FAILS_BEFORE_LOCK && emailFails < FAILS_BEFORE_LOCK) return;

    const strikes = await this.cache.increment(`landing:strike:${emailKey}`, 30 * 24 * 60 * 60);
    const lockSec = strikes >= 2 ? LOCK_3D_SEC : LOCK_12H_SEC;
    const until = Date.now() + lockSec * 1000;
    await this.cache.set(`landing:lock:email:${emailKey}`, { until }, lockSec);

    const ips = await this.failingIps(emailKey);
    for (const lockedIp of ips) {
      await this.lockIp(lockedIp, lockSec, until);
    }

    await this.cache.del(`landing:fail:${emailKey}:${ip}`);
    await this.cache.del(`landing:fail:email:${emailKey}`);
    await this.cache.del(`landing:fail-ips:${emailKey}`);
    this.logger.warn(
      `Welcome-back lock ${lockSec}s ref=${emailRef(emailKey)} strike=${strikes} ips=${ips.length}`,
    );
  }

  private async rememberFailingIp(emailKey: string, ip: string): Promise<void> {
    const key = `landing:fail-ips:${emailKey}`;
    const ips = (await this.cache.get<string[]>(key)) ?? [];
    if (!ips.includes(ip)) ips.push(ip);
    await this.cache.set(key, ips.slice(-8), 24 * 60 * 60);
  }

  private async failingIps(emailKey: string): Promise<string[]> {
    return (await this.cache.get<string[]>(`landing:fail-ips:${emailKey}`)) ?? [];
  }

  /** Never shorten an existing IP lock. */
  private async lockIp(ip: string, lockSec: number, until: number): Promise<void> {
    const key = `auth:ip-lock:${ip}`;
    const existing = await this.cache.get<{ until: number }>(key);
    const nextUntil = Math.max(existing?.until ?? 0, until);
    if (existing && existing.until >= nextUntil) return;
    const ttl = Math.max(lockSec, Math.ceil((nextUntil - Date.now()) / 1000));
    await this.cache.set(key, { until: nextUntil, scope: 'welcome-back-probe' }, ttl);
  }

  private async clearProbeFailures(emailKey: string, ip: string): Promise<void> {
    await this.cache.del(`landing:fail:${emailKey}:${ip}`);
    await this.cache.del(`landing:fail:email:${emailKey}`);
    await this.cache.del(`landing:fail-ips:${emailKey}`);
  }
}

function emailRef(email: string): string {
  return createHash('sha256').update(email).digest('hex').slice(0, 12);
}