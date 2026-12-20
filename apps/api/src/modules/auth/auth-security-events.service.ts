import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import { RedisCacheService } from '../../common/cache/redis-cache.service';
import { EmailAdapter } from '../notifications/adapters/email.adapter';
import { PrismaService } from '../../prisma/prisma.module';
import { DEFAULT_PLATFORM_SUPPORT_EMAIL } from '../marketing-inbound/marketing-inbound.constants';

export type AuthSecurityEvent =
  | 'USER_LOGIN'
  | 'USER_LOGIN_FAILED'
  | 'USER_LOGOUT'
  | 'USER_PASSWORD_CHANGED'
  | 'USER_PASSWORD_RESET';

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
    void this.record('USER_LOGIN', input.userId, input.churchId, input.ip, {
      email: input.email,
      method: input.method ?? 'password',
    });
  }

  recordLoginFailed(input: { emailKey: string; ip?: string | null }): void {
    const emailFingerprint = createHash('sha256').update(input.emailKey).digest('hex').slice(0, 16);
    void this.record('USER_LOGIN_FAILED', null, null, input.ip, {
      emailFingerprint,
    });
  }

  recordLogout(input: { userId: string; churchId: string | null; ip?: string | null }): void {
    void this.record('USER_LOGOUT', input.userId, input.churchId, input.ip, {});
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
    void this.record('USER_PASSWORD_CHANGED', input.userId, input.churchId, input.ip, {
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

    if (await this.shouldEmailAlert(action, actorId, churchId, metadata)) {
      const alert = this.formatAlert(action, metadata, ip);
      void this.notifyOwners(churchId, alert.subject, alert.body).catch(() => undefined);
    }
  }

  private async shouldEmailAlert(
    action: AuthSecurityEvent,
    actorId: string | null,
    churchId: string | null,
    metadata: Record<string, string>,
  ): Promise<boolean> {
    const bucket =
      action === 'USER_LOGIN' || action === 'USER_LOGOUT'
        ? `user:${actorId ?? 'anon'}`
        : action === 'USER_LOGIN_FAILED'
          ? `fail:${metadata.emailFingerprint ?? 'x'}`
          : `pwd:${actorId ?? 'anon'}`;
    const ttlSec =
      action === 'USER_LOGIN_FAILED'
        ? 15 * 60
        : action === 'USER_LOGIN' || action === 'USER_LOGOUT'
          ? 60 * 60
          : 5 * 60;
    const key = `auth:security-alert:${action}:${churchId ?? 'platform'}:${bucket}`;
    const seen = await this.cache.get<boolean>(key);
    if (seen) return false;
    await this.cache.set(key, true, ttlSec);
    return true;
  }

  private formatAlert(
    action: AuthSecurityEvent,
    metadata: Record<string, string>,
    ip?: string | null,
  ): { subject: string; body: string } {
    const ipLine = ip ? `IP: ${ip}` : 'IP: unknown';
    const emailLine = metadata.email ?? metadata.emailFingerprint ?? '—';
    switch (action) {
      case 'USER_LOGIN':
        return {
          subject: '[Church_Hub] Sign-in',
          body: `Successful sign-in\nEmail: ${emailLine}\n${ipLine}\nMethod: ${metadata.method ?? 'password'}`,
        };
      case 'USER_LOGIN_FAILED':
        return {
          subject: '[Church_Hub] Failed sign-in attempt',
          body: `Failed sign-in\nEmail: ${emailLine}\n${ipLine}`,
        };
      case 'USER_LOGOUT':
        return {
          subject: '[Church_Hub] Sign-out',
          body: `User signed out\n${ipLine}`,
        };
      case 'USER_PASSWORD_CHANGED':
      case 'USER_PASSWORD_RESET':
        return {
          subject: '[Church_Hub] Password updated',
          body: `Password changed (${metadata.via ?? 'change'})\n${ipLine}`,
        };
      default:
        return { subject: '[Church_Hub] Security event', body: `${action}\n${ipLine}` };
    }
  }

  private async notifyOwners(churchId: string | null, subject: string, body: string): Promise<void> {
    const recipients = await this.ownerEmails(churchId);
    if (!recipients.length) return;

    for (const to of recipients) {
      try {
        await this.email.send({
          churchId,
          to,
          subject,
          body: `${body}\n\n— Church_Hub Security`,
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