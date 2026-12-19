import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { SecurityAuditService } from '../security/security-audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailAdapter } from '../../modules/notifications/adapters/email.adapter';
import { marketingEmailShell } from '../../modules/platform/platform-marketing-email-shell';

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export type ContactIdentityProbeInput = {
  churchId: string;
  ip?: string | null;
  route?: string;
};

/**
 * Tracks anonymous public contact-identity pre-checks and alerts church
 * ADMIN/PASTOR when volume from one IP exceeds a sliding window threshold.
 */
@Injectable()
export class ContactIdentityProbeService {
  private readonly logger = new Logger(ContactIdentityProbeService.name);
  private readonly recentWrites = new Map<string, number>();
  private readonly alerted = new Map<string, number>();

  constructor(
    private readonly config: ConfigService,
    private readonly audit: SecurityAuditService,
    private readonly prisma: PrismaService,
    private readonly email: EmailAdapter,
  ) {}

  private threshold() {
    const n = parseInt(
      this.config.get<string>('CONTACT_PROBE_ABUSE_THRESHOLD') ?? '60',
      10,
    );
    return Number.isFinite(n) && n > 0 ? n : 60;
  }

  private windowMs() {
    const mins = parseInt(
      this.config.get<string>('CONTACT_PROBE_ABUSE_WINDOW_MINUTES') ?? '15',
      10,
    );
    return (Number.isFinite(mins) && mins > 0 ? mins : 15) * 60_000;
  }

  private dedupeMs() {
    const sec = parseInt(this.config.get<string>('CONTACT_PROBE_DEDUPE_SECONDS') ?? '3', 10);
    return (Number.isFinite(sec) && sec >= 0 ? sec : 3) * 1000;
  }

  recordProbe(input: ContactIdentityProbeInput): void {
    void this.recordProbeAsync(input).catch((err) =>
      this.logger.warn(
        `contact probe handling failed: ${err instanceof Error ? err.message : String(err)}`,
      ),
    );
  }

  /**
   * Blocks abusive public enumeration before revealing whether a contact exists.
   * Must be awaited on public check-contact routes (outreach / landing).
   */
  async guardPublicContactProbe(input: ContactIdentityProbeInput): Promise<void> {
    const now = Date.now();
    const windowMs = this.windowMs();
    const threshold = this.threshold();
    const route = input.route ?? 'contact-identity-check';

    if (input.ip?.trim()) {
      const since = new Date(now - windowMs);
      const ipCount = await this.audit.countSince({
        ip: input.ip.trim(),
        churchId: input.churchId,
        action: 'CONTACT_IDENTITY_PROBE',
        since,
      });
      if (ipCount >= threshold) {
        throw new HttpException(
          'Too many contact checks. Please try again later.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    await this.appendProbeDeduped(input, now, route);
  }

  private async recordProbeAsync(input: ContactIdentityProbeInput) {
    const now = Date.now();
    const windowMs = this.windowMs();
    const threshold = this.threshold();
    const route = input.route ?? 'contact-identity-check';

    await this.appendProbeDeduped(input, now, route);

    if (!input.ip?.trim()) return;

    const since = new Date(now - windowMs);
    const ipCount = await this.audit.countSince({
      ip: input.ip.trim(),
      churchId: input.churchId,
      action: 'CONTACT_IDENTITY_PROBE',
      since,
    });
    if (ipCount < threshold) return;

    const alertKey = `contact-probe:${input.churchId}:${input.ip}`;
    const lastAlert = this.alerted.get(alertKey) ?? 0;
    if (now - lastAlert < windowMs) return;
    this.alerted.set(alertKey, now);

    await this.audit.append({
      churchId: input.churchId,
      actorId: null,
      action: 'CONTACT_ENUMERATION_ABUSE',
      targetType: 'Other',
      targetId: input.churchId,
      ip: input.ip,
      metadata: {
        route,
        probeCount: ipCount,
        threshold,
        windowMinutes: Math.round(windowMs / 60_000),
      },
    });

    const church = await this.prisma.church.findUnique({
      where: { id: input.churchId },
      select: { name: true },
    });
    const staff = await this.prisma.user.findMany({
      where: {
        churchId: input.churchId,
        isActive: true,
        roles: { some: { role: { name: { in: ['ADMIN', 'PASTOR'] } } } },
      },
      select: { id: true, email: true, firstName: true },
    });

    const title = 'Security alert: repeated contact lookups on your public forms';
    const body = [
      `${church?.name ?? 'Your church'} received an unusually high number of public email/phone checks (${ipCount} in ${Math.round(windowMs / 60_000)} minutes).`,
      'This may indicate automated scraping. No contact details are stored in this alert.',
      input.ip ? `Source IP: ${input.ip}` : null,
      route ? `Route: ${route}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    if (staff.length) {
      await this.prisma.notification.createMany({
        data: staff.map((u) => ({
          id: randomUUID(),
          churchId: input.churchId,
          userId: u.id,
          type: 'SECURITY_ALERT',
          title,
          body,
          data: {
            kind: 'CONTACT_ENUMERATION_ABUSE',
            ip: input.ip,
            route,
          } as Prisma.InputJsonValue,
        })),
      });
    }

    const html = marketingEmailShell({
      eyebrow: 'Church_Hub Security',
      headline: 'Public contact check spike',
      subhead: church?.name ?? 'Your church',
      bodyHtml: `
        <p>Hi {{firstName}},</p>
        <p>We detected <strong>${ipCount}+ public email/phone checks</strong> in
        ${Math.round(windowMs / 60_000)} minutes on your church’s public forms.</p>
        <p>This may indicate automated scraping. No contact details are included in this alert.</p>
        ${input.ip ? `<p><strong>Source IP:</strong> ${escapeHtml(input.ip)}</p>` : ''}
        <p style="color:#64748b;font-size:13px;">— Church_Hub Security</p>
      `,
    }).replace(/\{\{churchName\}\}/g, escapeHtml(church?.name ?? 'Church'));

    for (const u of staff) {
      if (!u.email) continue;
      try {
        await this.email.send({
          churchId: input.churchId,
          to: u.email,
          subject: `[Church_Hub] Security alert — public contact lookup spike`,
          body: `Hi ${u.firstName},\n\n${body}\n\n— Church_Hub Security`,
          html: html.replace(/\{\{firstName\}\}/g, escapeHtml(u.firstName || 'there')),
          purpose: 'auth',
        });
      } catch (err) {
        this.logger.warn(
          `Contact probe alert email failed for ${u.email}: ${err instanceof Error ? err.message : err}`,
        );
      }
    }
  }

  private async appendProbeDeduped(
    input: ContactIdentityProbeInput,
    now: number,
    route: string,
  ): Promise<void> {
    const dedupeMs = this.dedupeMs();
    const writeKey = `${input.churchId}|${input.ip ?? ''}|${route}`;
    const lastWrite = this.recentWrites.get(writeKey) ?? 0;
    if (dedupeMs > 0 && now - lastWrite < dedupeMs) return;
    this.recentWrites.set(writeKey, now);

    await this.audit.append({
      churchId: input.churchId,
      actorId: null,
      action: 'CONTACT_IDENTITY_PROBE',
      targetType: 'Other',
      targetId: input.churchId,
      ip: input.ip ?? null,
      metadata: { route },
    });
  }
}