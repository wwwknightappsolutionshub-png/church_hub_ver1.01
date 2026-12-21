import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import { RedisCacheService } from '../../common/cache/redis-cache.service';
import { EmailAdapter } from '../notifications/adapters/email.adapter';
import { PrismaService } from '../../prisma/prisma.module';
import { DEFAULT_PLATFORM_SUPPORT_EMAIL } from '../marketing-inbound/marketing-inbound.constants';
import { brandPlainUpdate, loadChurchMailBrand } from '../communications/operational-email';

export type AuthSecurityEvent =
  | 'USER_LOGIN'
  | 'USER_LOGIN_FAILED'
  | 'USER_LOGOUT'
  | 'USER_PASSWORD_CHANGED'
  | 'USER_PASSWORD_RESET';

const FAILED_BURST_THRESHOLD = 5;
const FAILED_BURST_WINDOW_SEC = 15 * 60;
const KNOWN_IP_TTL_SEC = 30 * 24 * 60 * 60;

function emailFingerprint(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 16);
}

function sanitizeClientIp(ip: string | null | undefined): string | null {
  if (!ip?.trim()) return null;
  const norm = ip.trim().slice(0, 64);
  if (!/^[a-fA-F0-9.:]+$/.test(norm)) return null;
  return norm;
}

@Injectable()
export class AuthSecurityEventsService {
  private readonly logger = new Logger(AuthSecurityEventsService.name);

  constructor(
    private readonly audit: SecurityAuditService,
    private readonly prisma: PrismaService,
    private readonly email: EmailAdapter,
    private readonly config: ConfigService,
    private readonly cache: RedisCacheService,
  ) {}

  recordLoginSuccess(input: {
    userId: string;
    churchId: string | null;
    email: string;
    ip?: string | null;
    method?: string;
  }): void {
    void this.record('USER_LOGIN', input.userId, input.churchId, sanitizeClientIp(input.ip), {
      emailFingerprint: emailFingerprint(input.email),
      method: input.method ?? 'password',
    });
  }

  recordLoginFailed(input: {
    emailKey: string;
    ip?: string | null;
    churchId?: string | null;
  }): void {
    void this.record('USER_LOGIN_FAILED', null, input.churchId ?? null, sanitizeClientIp(input.ip), {
      emailFingerprint: emailFingerprint(input.emailKey),
    });
  }

  recordLogout(input: { userId: string; churchId: string | null; ip?: string | null }): void {
    void this.record('USER_LOGOUT', input.userId, input.churchId, sanitizeClientIp(input.ip), {});
  }

  recordMagicLinkBatchIssued(input: {
    batchId: string;
    optionCount: number;
    emailFingerprint: string;
    ip?: string | null;
  }): void {
    void this.audit.append({
      churchId: null,
      actorId: null,
      action: 'MAGIC_LINK_BATCH_ISSUED',
      targetType: 'Authz',
      targetId: input.batchId,
      ip: input.ip ?? null,
      metadata: {
        optionCount: String(input.optionCount),
        emailFingerprint: input.emailFingerprint,
      },
    });
  }

  recordPasswordChanged(input: {
    userId: string;
    churchId: string | null;
    ip?: string | null;
    via?: 'change' | 'reset';
  }): void {
    void this.record('USER_PASSWORD_CHANGED', input.userId, input.churchId, sanitizeClientIp(input.ip), {
      via: input.via ?? 'change',
    });
  }

  private async record(
    action: AuthSecurityEvent,
    actorId: string | null,
    churchId: string | null,
    ip: string | null | undefined,
    metadata: Record<string, string>,
  ): Promise<void> {
    await this.audit.append({
      churchId,
      actorId,
      action,
      targetType: 'User',
      targetId: actorId,
      ip: ip ?? null,
      metadata,
    });

    if (action === 'USER_LOGIN' || action === 'USER_LOGOUT') {
      if (action === 'USER_LOGIN') {
        try {
          await this.maybeEmailNewIpLogin(actorId, churchId, ip, metadata);
        } catch {
          /* non-fatal */
        }
      }
      return;
    }

    if (action === 'USER_LOGIN_FAILED') {
      if (!(await this.shouldEmailFailedBurst(metadata.emailFingerprint ?? 'x', ip))) {
        return;
      }
    } else if (!(await this.shouldEmailPasswordAlert(actorId, churchId))) {
      return;
    }

    const alert = this.formatAlert(action, metadata, ip);
    void this.notifyOwners(churchId, alert.subject, alert.body, alert.headline).catch(
      () => undefined,
    );
  }

  private async shouldEmailPasswordAlert(
    actorId: string | null,
    churchId: string | null,
  ): Promise<boolean> {
    const key = `auth:security-alert:USER_PASSWORD_CHANGED:${churchId ?? 'platform'}:pwd:${actorId ?? 'anon'}`;
    const seen = await this.cache.get<boolean>(key);
    if (seen) return false;
    await this.cache.set(key, true, 5 * 60);
    return true;
  }

  private async shouldEmailFailedBurst(
    emailFingerprint: string,
    ip: string | null | undefined,
  ): Promise<boolean> {
    const ipBucket = sanitizeClientIp(ip) ?? 'unknown';
    const countKey = `auth:fail-count:${emailFingerprint}:${ipBucket}`;
    const next = await this.cache.increment(countKey, FAILED_BURST_WINDOW_SEC);
    if (next < FAILED_BURST_THRESHOLD) return false;

    const alertKey = `auth:security-alert:USER_LOGIN_FAILED_BURST:${emailFingerprint}:${ipBucket}`;
    const seen = await this.cache.get<boolean>(alertKey);
    if (seen) return false;
    await this.cache.set(alertKey, true, FAILED_BURST_WINDOW_SEC);
    return true;
  }

  private async maybeEmailNewIpLogin(
    userId: string | null,
    churchId: string | null,
    ip: string | null | undefined,
    metadata: Record<string, string>,
  ): Promise<void> {
    if (!userId || !churchId) return;
    const ipNorm = sanitizeClientIp(ip);
    if (!ipNorm) return;

    const ipHash = createHash('sha256').update(ipNorm).digest('hex').slice(0, 12);
    const ipKey = `auth:login-ip:${userId}:${ipHash}`;
    if (await this.cache.get<boolean>(ipKey)) return;

    const anyKey = `auth:login-ip-any:${userId}`;
    const hadPriorIp = await this.cache.get<boolean>(anyKey);
    await this.cache.set(ipKey, true, KNOWN_IP_TTL_SEC);
    if (!hadPriorIp) {
      await this.cache.set(anyKey, true, KNOWN_IP_TTL_SEC);
      return;
    }

    const dedup = `auth:alert:new-ip:${userId}:${ipHash}`;
    if (await this.cache.get<boolean>(dedup)) return;
    await this.cache.set(dedup, true, 24 * 60 * 60);

    const alert = this.formatAlert(
      'USER_LOGIN',
      { ...metadata, newIp: '1', userId: userId },
      ipNorm,
    );
    await this.notifyOwners(churchId, alert.subject, alert.body, alert.headline);
  }

  private formatAlert(
    action: AuthSecurityEvent,
    metadata: Record<string, string>,
    ip?: string | null,
  ): { subject: string; body: string; headline: string } {
    const ipLine = ip ? `IP: ${ip}` : 'IP: unknown';
    const fpLine = metadata.emailFingerprint
      ? `Account fingerprint: ${metadata.emailFingerprint}`
      : null;
    if (metadata.newIp === '1') {
      return {
        subject: '[Church_Hub] Sign-in from new location',
        headline: 'Sign-in from new location',
        body: `A user signed in from an IP address not seen in the last 30 days.\nUser ID: ${metadata.userId ?? 'unknown'}\n${ipLine}\nMethod: ${metadata.method ?? 'password'}`,
      };
    }
    switch (action) {
      case 'USER_LOGIN_FAILED':
        return {
          subject: '[Church_Hub] Repeated failed sign-in attempts',
          headline: 'Repeated failed sign-in attempts',
          body: `Multiple failed sign-in attempts were detected.\n${fpLine ?? 'Account: unknown'}\n${ipLine}`,
        };
      case 'USER_PASSWORD_CHANGED':
      case 'USER_PASSWORD_RESET':
        return {
          subject: '[Church_Hub] Password updated',
          headline: 'Password updated',
          body: `Password changed (${metadata.via ?? 'change'})\n${ipLine}`,
        };
      default:
        return {
          subject: '[Church_Hub] Security event',
          headline: 'Security event',
          body: `${action}\n${ipLine}`,
        };
    }
  }

  private async notifyOwners(
    churchId: string | null,
    subject: string,
    body: string,
    headline: string,
  ): Promise<void> {
    const recipients = await this.ownerEmails(churchId);
    if (!recipients.length) return;

    const churchName = churchId
      ? (await loadChurchMailBrand(this.prisma, churchId)).name
      : 'Church_Hub';
    const html = brandPlainUpdate({
      churchName,
      eyebrow: 'Security',
      headline,
      plain: `${body}\n\n— Church_Hub Security`,
      footerNote: 'Unusual activity rules are described in your church security audit log.',
    });

    for (const to of recipients) {
      try {
        await this.email.send({
          churchId,
          to,
          subject,
          body: `${body}\n\n— Church_Hub Security`,
          html,
          purpose: 'auth',
        });
      } catch (err) {
        this.logger.warn(
          `Security alert email failed for ${to}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  private async ownerEmails(churchId: string | null): Promise<string[]> {
    const platformInbox =
      this.config.get<string>('SECURITY_ALERT_EMAIL') ??
      this.config.get<string>('PLATFORM_SUPPORT_INBOX') ??
      process.env.PLATFORM_SUPPORT_INBOX ??
      DEFAULT_PLATFORM_SUPPORT_EMAIL;

    if (!churchId) {
      return platformInbox ? [platformInbox] : [];
    }

    const staff = await this.prisma.user.findMany({
      where: {
        churchId,
        isActive: true,
        roles: { some: { role: { name: { in: ['ADMIN', 'PASTOR'] } } } },
      },
      select: { email: true },
      take: 8,
    });
    const emails = staff.map((u) => u.email).filter(Boolean);
    return emails.length ? emails : platformInbox ? [platformInbox] : [];
  }
}