import {
  BadRequestException,
  ConflictException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { OutreachCaptureSource, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import * as QRCode from 'qrcode';
import { CONTACT_IDENTITY_EXISTS_MESSAGE, sanitizeEmail } from '@church-hub/shared-types';
import { normalizeChurchContactPhone } from '../../common/identity/church-contact-identity.util';
import { PrismaService } from '../../prisma/prisma.module';
import { FollowUpService } from '../follow-up/follow-up.service';
import { SmsAdapter } from '../notifications/adapters/sms.adapter';
import { EmailAdapter } from '../notifications/adapters/email.adapter';
import { AutomationEmailTemplatesService } from '../automation/automation-email-templates.service';
import {
  DEFAULT_WELCOME_EMAIL_BODY,
  DEFAULT_WELCOME_EMAIL_SUBJECT,
  DEFAULT_WELCOME_SMS,
} from './outreach.constants';
import { OutreachSyncConflictService } from './outreach-sync-conflict.service';
import {
  outreachPayloadsConflict,
  type OutreachCapturePayload,
} from './outreach-sync.util';
import {
  buildOutreachCaptureUrl,
  resolveOutreachCaptureBaseUrl,
} from './outreach-capture-url.util';
import {
  decryptOutreachContactFields,
  encryptOutreachContactFields,
} from './outreach-pii.crypto';
import { OutreachDedupeService } from './outreach-dedupe.service';
import { formatDuplicateMatchesForClient } from './outreach-dedupe.present';
import { OutreachCampaignService } from './outreach-campaign.service';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import { ChurchContactIdentityService } from '../../common/identity/church-contact-identity.service';
import { ContactIdentityProbeService } from '../../common/identity/contact-identity-probe.service';
import {
  type CaptureContactTrustOptions,
  type OutreachCaptureInput,
  stripUntrustedCaptureFlags,
} from './outreach-capture.types';

@Injectable()
export class OutreachService {
  private readonly logger = new Logger(OutreachService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly followUp: FollowUpService,
    private readonly sms: SmsAdapter,
    private readonly email: EmailAdapter,
    private readonly emailTemplates: AutomationEmailTemplatesService,
    @Inject(forwardRef(() => OutreachSyncConflictService))
    private readonly syncConflicts: OutreachSyncConflictService,
    private readonly dedupe: OutreachDedupeService,
    private readonly campaigns: OutreachCampaignService,
    private readonly audit: SecurityAuditService,
    private readonly contactIdentity: ChurchContactIdentityService,
    private readonly contactProbes: ContactIdentityProbeService,
  ) {}

  private contactToPayload(contact: {
    firstName: string;
    lastName: string | null;
    phone: string | null;
    email: string | null;
    notes: string | null;
    evangelistId: string | null;
    latitude: number | null;
    longitude: number | null;
    locationLabel: string | null;
  }): OutreachCapturePayload {
    const plain = decryptOutreachContactFields({
      phone: contact.phone,
      email: contact.email,
      notes: contact.notes,
      locationLabel: contact.locationLabel,
    });
    return {
      firstName: contact.firstName,
      lastName: contact.lastName ?? undefined,
      phone: plain.phone ?? undefined,
      email: plain.email ?? undefined,
      notes: plain.notes ?? undefined,
      evangelistId: contact.evangelistId ?? undefined,
      latitude: contact.latitude ?? undefined,
      longitude: contact.longitude ?? undefined,
      locationLabel: plain.locationLabel ?? undefined,
    };
  }

  private composeLocationLabel(data: {
    phone?: string;
    postcode?: string;
    locationLabel?: string;
    addressStreet?: string;
    addressCity?: string;
    addressState?: string;
    addressPostal?: string;
    addressCountry?: string;
  }): string | undefined {
    const isUk = (data.phone ?? '').startsWith('+44');
    if (!isUk) {
      const structured = [
        data.addressStreet,
        data.addressCity,
        data.addressState,
        data.addressPostal,
        data.addressCountry,
      ]
        .filter(Boolean)
        .join(', ');
      if (structured) return structured;
    }
    const parts = [data.postcode, data.locationLabel].filter(Boolean);
    return parts.length ? parts.join(' · ') : data.locationLabel;
  }

  private applyTemplate(text: string, name: string, churchName: string) {
    return text.replace(/\{\{name\}\}/gi, name).replace(/\{\{church\}\}/gi, churchName);
  }

  async getStats(churchId: string) {
    const [total, today, welcomeSent, pendingSync, qrScans] = await Promise.all([
      this.prisma.outreachContact.count({ where: { churchId } }),
      this.prisma.outreachContact.count({
        where: {
          churchId,
          capturedAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      }),
      this.prisma.outreachContact.count({
        where: { churchId, welcomeSentAt: { not: null } },
      }),
      this.prisma.syncQueueItem.count({
        where: { churchId, status: { in: ['PENDING', 'FAILED'] } },
      }),
      this.prisma.evangelistQrCode.aggregate({
        where: { churchId, isActive: true },
        _sum: { scanCount: true },
      }),
    ]);

    return {
      total,
      today,
      welcomeSent,
      pendingSync,
      qrScans: qrScans._sum.scanCount ?? 0,
    };
  }

  async captureContact(
    churchId: string,
    data: OutreachCaptureInput,
    trust: CaptureContactTrustOptions = {},
  ) {
    const safe = stripUntrustedCaptureFlags(data);
    const allowDuplicateOverride = trust.allowDuplicateOverride === true;
    const capturedByUserId = trust.capturedByUserId;
    const captureSource: OutreachCaptureSource = trust.captureSource ?? 'MANUAL';
    const exposeDuplicatePii = trust.exposeDuplicatePii === true;
    if (!safe.gdprConsent) {
      throw new BadRequestException('GDPR consent is required to save this contact');
    }
    if (safe.photoUrl && !safe.photoConsent) {
      throw new BadRequestException('Photo consent is required before uploading a photo');
    }

    if (safe.evangelistId) {
      const evangelist = await this.prisma.member.findFirst({
        where: { id: safe.evangelistId, churchId },
        select: { id: true },
      });
      if (!evangelist) {
        throw new BadRequestException('Evangelist not found in this church');
      }
    }

    const duplicateMatches = await this.dedupe.findActiveJourneyDuplicates(
      churchId,
      safe.phone,
      safe.email,
    );
    if (duplicateMatches.length > 0 && !allowDuplicateOverride) {
      throw new ConflictException({
        code: 'DUPLICATE_JOURNEY',
        message:
          'An active Establishment journey already exists for this phone or email.',
        matches: formatDuplicateMatchesForClient(duplicateMatches, exposeDuplicatePii),
      });
    }
    if (duplicateMatches.length > 0 && allowDuplicateOverride && capturedByUserId) {
      await this.audit.append({
        churchId,
        actorId: capturedByUserId,
        action: 'OUTREACH_DEDUPE_OVERRIDE',
        targetType: 'Other',
        targetId: duplicateMatches[0]?.followUpId ?? null,
        metadata: { matchCount: duplicateMatches.length },
      });
    }

    const resolvedCampaignId = await this.campaigns.resolveCampaignForCapture(
      churchId,
      safe.campaignId,
    );

    if (safe.clientId) {
      const dup = await this.prisma.outreachContact.findUnique({
        where: { clientId: safe.clientId },
      });
      if (dup) {
        // Global unique clientId — never return or mutate another tenant's capture.
        if (dup.churchId !== churchId) {
          throw new BadRequestException('Capture clientId is already in use');
        }
        const serverPayload = this.contactToPayload(dup);
        const clientPayload = safe as OutreachCapturePayload;
        if (outreachPayloadsConflict(serverPayload, clientPayload)) {
          await this.syncConflicts.recordConflict(
            churchId,
            safe.clientId,
            'OUTREACH_CAPTURE',
            serverPayload,
            clientPayload,
            dup.id,
          );
          await this.prisma.outreachContact.update({
            where: { id: dup.id },
            data: { syncStatus: 'CONFLICT' },
          });
          await this.prisma.syncQueueItem.updateMany({
            where: {
              churchId,
              clientId: safe.clientId,
              entityType: 'OUTREACH_CAPTURE',
            },
            data: { status: 'CONFLICT' },
          });
          throw new BadRequestException({
            message: 'Outreach capture conflict — resolve in sync conflicts',
            code: 'SYNC_CONFLICT',
            clientId: safe.clientId,
          });
        }
        return this.decryptContactRow(dup);
      }
    }

    if (safe.qrCodeId) {
      const qr = await this.prisma.evangelistQrCode.findFirst({
        where: { id: safe.qrCodeId, churchId, isActive: true },
        select: { id: true },
      });
      if (!qr) {
        throw new BadRequestException('QR code not found for this church');
      }
      await this.prisma.evangelistQrCode.update({
        where: { id: qr.id },
        data: { scanCount: { increment: 1 } },
      });
    }

    await this.contactIdentity.assertUnique(churchId, {
      emails: [safe.email],
      phones: [safe.phone],
    });

    const locationLabel = this.composeLocationLabel(safe);
    const addressPostal = safe.addressPostal ?? safe.postcode;
    const encrypted = encryptOutreachContactFields({
      phone: safe.phone,
      email: safe.email,
      locationLabel,
      addressStreet: safe.addressStreet,
      addressCity: safe.addressCity,
      addressState: safe.addressState,
      addressCountry: safe.addressCountry,
      addressPostal,
      pickupAddress: safe.pickupAddress,
      busPickupNotes: safe.busPickupNotes,
      notes: safe.notes,
      voiceNotes: safe.voiceNotes,
      referredBy: safe.referredBy?.trim() || null,
    });

    const contact = await this.prisma.outreachContact.create({
      data: {
        churchId,
        clientId: safe.clientId ?? randomBytes(12).toString('hex'),
        evangelistId: safe.evangelistId,
        qrCodeId: safe.qrCodeId,
        campaignId: resolvedCampaignId,
        captureSource,
        capturedByUserId: capturedByUserId ?? null,
        firstName: safe.firstName,
        lastName: safe.lastName,
        phone: encrypted.phone,
        email: encrypted.email,
        latitude: safe.latitude,
        longitude: safe.longitude,
        locationLabel: encrypted.locationLabel,
        addressStreet: encrypted.addressStreet,
        addressCity: encrypted.addressCity,
        addressState: encrypted.addressState,
        addressCountry: encrypted.addressCountry,
        addressPostal: encrypted.addressPostal,
        photoConsent: safe.photoConsent ?? false,
        gdprConsent: true,
        gdprConsentAt: new Date(),
        photoUrl: safe.photoUrl,
        notes: encrypted.notes,
        voiceNotes: encrypted.voiceNotes,
        referredBy: encrypted.referredBy,
        needsBusPickup: safe.needsBusPickup ?? false,
        pickupAddress: encrypted.pickupAddress,
        busPickupNotes: encrypted.busPickupNotes,
        capturedAt: safe.capturedAt ? new Date(safe.capturedAt) : new Date(),
        syncStatus: 'SYNCED',
        convertStage: 'CAPTURED',
      },
      include: {
        evangelist: { select: { firstName: true, lastName: true } },
      },
    });

    await this.followUp.createFromOutreach(churchId, {
      firstName: safe.firstName,
      lastName: safe.lastName,
      phone: safe.phone,
      email: safe.email,
      contactPostcode: safe.postcode ?? safe.addressPostal ?? undefined,
      notes: [safe.notes, safe.voiceNotes].filter(Boolean).join(' '),
      outreachContactId: contact.id,
      evangelistMemberId: safe.evangelistId,
      capturedByUserId: capturedByUserId,
      referredBy: safe.referredBy,
    }).catch((err) => {
      this.logger.warn(
        `Follow-up pipeline sync failed after outreach capture ${contact.id} (registration still saved): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    });

    // Immediate welcome SMS/WhatsApp is off by default — NEW_LEAD automation
    // sends WhatsApp + email. Opt in with sendWelcome: true (e.g. manual resend flows).
    if (safe.sendWelcome === true) {
      try {
        await this.sendWelcomeMessage(churchId, contact.id);
      } catch (err) {
        this.logger.warn(
          `Welcome message failed after outreach capture ${contact.id} (registration still saved): ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    const saved = await this.prisma.outreachContact.findUnique({
      where: { id: contact.id },
      include: { evangelist: { select: { firstName: true, lastName: true } } },
    });
    return saved ? this.decryptContactRow(saved) : saved;
  }

  private decryptContactRow<T extends Record<string, unknown>>(row: T): T {
    return {
      ...row,
      ...decryptOutreachContactFields(row as Parameters<typeof decryptOutreachContactFields>[0]),
    };
  }

  async sendWelcomeMessage(churchId: string, contactId: string) {
    const raw = await this.prisma.outreachContact.findFirst({
      where: { id: contactId, churchId },
    });
    if (!raw) throw new NotFoundException('Contact not found');
    const contact = this.decryptContactRow(raw);

    const church = await this.prisma.church.findUnique({ where: { id: churchId } });
    const churchName = church?.name ?? 'Our church';
    const name = contact.firstName;
    const fullName = [contact.firstName, contact.lastName].filter(Boolean).join(' ').trim() || name;

    let emailed = false;
    let texted = false;

    if (contact.email) {
      try {
        const rendered = await this.emailTemplates.render(churchId, 'OUTREACH_WELCOME', {
          churchName,
          firstName: name,
          fullName,
          name,
          church: churchName,
        });
        const plain = rendered.bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        await this.email.send({
          to: contact.email,
          subject: rendered.subject,
          body: plain,
          html: rendered.bodyHtml,
          churchId,
          purpose: 'onboarding',
        });
        emailed = true;
      } catch (err) {
        this.logger.warn(
          `Branded outreach welcome failed for ${contact.email}; falling back to plain text: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
        try {
          await this.email.send({
            to: contact.email,
            subject: this.applyTemplate(DEFAULT_WELCOME_EMAIL_SUBJECT, name, churchName),
            body: this.applyTemplate(DEFAULT_WELCOME_EMAIL_BODY, name, churchName),
            churchId,
            purpose: 'onboarding',
          });
          emailed = true;
        } catch (fallbackErr) {
          this.logger.warn(
            `Plain outreach welcome email also failed for ${contact.email}: ${
              fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr)
            }`,
          );
        }
      }
    }
    if (contact.phone) {
      try {
        await this.sms.sendWhatsApp({
          to: contact.phone,
          body: this.applyTemplate(DEFAULT_WELCOME_SMS, name, churchName),
          churchId,
        });
        texted = true;
      } catch (err) {
        this.logger.warn(
          `Outreach welcome WhatsApp/SMS failed for ${contact.phone}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    if (!emailed && !texted) {
      return contact;
    }

    const updated = await this.prisma.outreachContact.update({
      where: { id: contactId },
      data: { welcomeSentAt: new Date() },
    });
    return this.decryptContactRow(updated);
  }

  async queueOfflineCapture(
    churchId: string,
    items: Array<{
      clientId: string;
      entityType: string;
      payload: Record<string, unknown>;
      capturedAt: string;
    }>,
    syncUserId?: string,
  ) {
    const results = [];
    for (const item of items) {
      const existing = await this.prisma.syncQueueItem.findUnique({
        where: {
          churchId_clientId_entityType: {
            churchId,
            clientId: item.clientId,
            entityType: item.entityType,
          },
        },
      });

      if (existing?.status === 'SYNCED') {
        results.push({ clientId: item.clientId, status: 'SYNCED', duplicate: true });
        continue;
      }

      const queueItem = await this.prisma.syncQueueItem.upsert({
        where: {
          churchId_clientId_entityType: {
            churchId,
            clientId: item.clientId,
            entityType: item.entityType,
          },
        },
        create: {
          churchId,
          clientId: item.clientId,
          entityType: item.entityType,
          payload: item.payload as Prisma.InputJsonValue,
          capturedAt: new Date(item.capturedAt),
          status: 'PENDING',
        },
        update: {
          payload: item.payload as Prisma.InputJsonValue,
          status: 'PENDING',
          attempts: { increment: 1 },
        },
      });

      try {
        if (item.entityType === 'OUTREACH_CAPTURE') {
          const payload = item.payload as OutreachCaptureInput;
          await this.captureContact(
            churchId,
            { ...payload, clientId: item.clientId, capturedAt: item.capturedAt },
            {
              captureSource: 'SYNC',
              capturedByUserId: syncUserId,
            },
          );
        }
        await this.prisma.syncQueueItem.update({
          where: { id: queueItem.id },
          data: { status: 'SYNCED', syncedAt: new Date() },
        });
        results.push({ clientId: item.clientId, status: 'SYNCED' });
      } catch (err) {
        const isConflict =
          err instanceof BadRequestException &&
          typeof err.getResponse() === 'object' &&
          (err.getResponse() as { code?: string }).code === 'SYNC_CONFLICT';
        await this.prisma.syncQueueItem.update({
          where: { id: queueItem.id },
          data: {
            status: isConflict ? 'CONFLICT' : 'FAILED',
            attempts: { increment: 1 },
            lastError: err instanceof Error ? err.message : 'Sync failed',
          },
        });
        results.push({
          clientId: item.clientId,
          status: isConflict ? 'CONFLICT' : 'FAILED',
          error: err instanceof Error ? err.message : 'Sync failed',
        });
      }
    }
    return { results, synced: results.filter((r) => r.status === 'SYNCED').length, failed: results.filter((r) => r.status === 'FAILED').length };
  }

  async getSyncQueue(churchId: string) {
    return this.prisma.syncQueueItem.findMany({
      where: { churchId, status: { in: ['PENDING', 'FAILED', 'SYNCING'] } },
      orderBy: { capturedAt: 'asc' },
      take: 50,
    });
  }

  async generateEvangelistQr(churchId: string, memberId: string, baseUrl: string) {
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, churchId },
    });
    if (!member) throw new NotFoundException('Member not found');

    const code = randomBytes(8).toString('hex');
    const captureUrl = buildOutreachCaptureUrl(baseUrl, code);

    const qr = await this.prisma.evangelistQrCode.create({
      data: {
        churchId,
        memberId,
        isChurchWide: false,
        code,
        nfcUrl: captureUrl,
      },
      include: {
        church: { select: { name: true, slug: true } },
      },
    });

    const qrDataUrl = await QRCode.toDataURL(captureUrl, { width: 400, margin: 2, color: { dark: '#1e3a8a' } });

    return {
      ...qr,
      evangelistName: `${member.firstName} ${member.lastName}`,
      captureUrl,
      qrDataUrl,
      nfcInstructions: 'Program this URL to an NFC tag for tap-to-register outreach.',
    };
  }

  /** Stable church-level Team QR — refresh only regenerates the image, not the code. */
  async getOrCreateChurchQr(churchId: string, baseUrl: string) {
    const church = await this.prisma.church.findUnique({
      where: { id: churchId },
      select: { id: true, name: true, slug: true },
    });
    if (!church) throw new NotFoundException('Church not found');

    // Prefer a single active church-wide QR; deactivate personal evangelist QRs.
    await this.prisma.evangelistQrCode.updateMany({
      where: { churchId, isChurchWide: false, isActive: true },
      data: { isActive: false },
    });

    const churchWide = await this.prisma.evangelistQrCode.findMany({
      where: { churchId, isChurchWide: true, isActive: true },
      orderBy: { createdAt: 'asc' },
    });

    let qr = churchWide[0] ?? null;
    if (churchWide.length > 1) {
      await this.prisma.evangelistQrCode.updateMany({
        where: { id: { in: churchWide.slice(1).map((c) => c.id) } },
        data: { isActive: false },
      });
    }

    const publicBase = resolveOutreachCaptureBaseUrl(baseUrl);

    if (!qr) {
      const code = randomBytes(8).toString('hex');
      const captureUrl = buildOutreachCaptureUrl(publicBase, code);
      qr = await this.prisma.evangelistQrCode.create({
        data: {
          churchId,
          memberId: null,
          isChurchWide: true,
          code,
          nfcUrl: captureUrl,
        },
      });
    }

    // Always rebuild from current public origin so QR/NFC never stick to a stale host
    // (e.g. legacy church-hub.wazconnect.com after migrating to church-hub.online).
    const captureUrl = buildOutreachCaptureUrl(publicBase, qr.code);
    if (qr.nfcUrl !== captureUrl) {
      qr = await this.prisma.evangelistQrCode.update({
        where: { id: qr.id },
        data: { nfcUrl: captureUrl },
      });
    }

    const qrDataUrl = await QRCode.toDataURL(captureUrl, {
      width: 400,
      margin: 2,
      color: { dark: '#1e3a8a' },
    });

    return {
      ...qr,
      evangelistName: church.name,
      captureUrl,
      qrDataUrl,
      isChurchWide: true,
      nfcInstructions: 'Program this URL to an NFC tag for tap-to-register outreach.',
    };
  }

  async getOrCreateMyQr(churchId: string, userId: string, baseUrl: string) {
    // Team QR is church-wide; personal member attribution is collected as "Who referred you?"
    void userId;
    return this.getOrCreateChurchQr(churchId, baseUrl);
  }

  async resolveQrCode(code: string) {
    const qr = await this.prisma.evangelistQrCode.findUnique({
      where: { code },
      include: {
        church: { select: { id: true, name: true, slug: true } },
      },
    });
    if (!qr || !qr.isActive) throw new NotFoundException('QR / NFC link not found');

    let evangelistName = qr.church.name;
    if (qr.memberId && !qr.isChurchWide) {
      const member = await this.prisma.member.findUnique({
        where: { id: qr.memberId },
        select: { firstName: true, lastName: true },
      });
      if (member) evangelistName = `${member.firstName} ${member.lastName}`;
    }

    return {
      ...qr,
      evangelistName,
    };
  }

  async checkRegisterContact(
    code: string,
    emailRaw?: string,
    phoneRaw?: string,
    meta?: { ipAddress?: string | null; route?: string },
  ) {
    const qr = await this.resolveQrCode(code);
    const email = emailRaw ? sanitizeEmail(emailRaw) : '';
    const phone = phoneRaw ? normalizeChurchContactPhone(phoneRaw) : undefined;
    if (!email && !phone) {
      return { available: true as const, message: null };
    }
    await this.contactProbes.guardPublicContactProbe({
      churchId: qr.churchId,
      ip: meta?.ipAddress,
      route: meta?.route ?? `GET /outreach/register/${code}/check-contact`,
    });
    const conflicts = await this.contactIdentity.findConflicts(qr.churchId, {
      emails: email ? [email] : [],
      phones: phone ? [phone] : [],
    });
    if (conflicts.length > 0) {
      return {
        available: false as const,
        message: CONTACT_IDENTITY_EXISTS_MESSAGE,
      };
    }
    return { available: true as const, message: null };
  }

  /** @deprecated Prefer checkRegisterContact — kept for older clients. */
  async checkRegisterEmail(code: string, emailRaw: string) {
    const result = await this.checkRegisterContact(code, emailRaw, undefined);
    return {
      available: result.available,
      message: result.message,
    };
  }

  async publicSelfRegister(
    code: string,
    data: {
      firstName: string;
      lastName?: string;
      phone?: string;
      email?: string;
      notes?: string;
      referredBy?: string;
      postcode?: string;
      gdprConsent?: boolean;
    },
  ) {
    const qr = await this.resolveQrCode(code);
    const email = sanitizeEmail(data.email ?? '');
    await this.contactIdentity.assertUnique(qr.churchId, {
      emails: email ? [email] : [],
      phones: data.phone ? [data.phone] : [],
    });

    const evangelistId =
      qr.isChurchWide || !qr.memberId ? undefined : qr.memberId;
    return this.captureContact(
      qr.churchId,
      {
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone ?? '',
        email: email || undefined,
        notes: data.notes,
        referredBy: data.referredBy,
        postcode: data.postcode,
        qrCodeId: qr.id,
        evangelistId,
        gdprConsent: data.gdprConsent ?? false,
        photoConsent: false,
        sendWelcome: false,
      },
      { captureSource: 'PUBLIC_QR' },
    );
  }

  async listContacts(churchId: string, evangelistId?: string, convertStage?: string) {
    const rows = await this.prisma.outreachContact.findMany({
      where: {
        churchId,
        ...(evangelistId ? { evangelistId } : {}),
        ...(convertStage ? { convertStage: convertStage as never } : {}),
      },
      include: {
        evangelist: { select: { firstName: true, lastName: true } },
        followUp: { select: { id: true, stage: true } },
        member: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { capturedAt: 'desc' },
      take: 500,
    });
    return rows.map((row) => this.decryptContactRow(row));
  }

  async listTeamQrCodes(churchId: string) {
    const codes = await this.prisma.evangelistQrCode.findMany({
      where: { churchId, isActive: true },
      orderBy: [{ isChurchWide: 'desc' }, { scanCount: 'desc' }],
    });

    const memberIds = codes.map((c) => c.memberId).filter((id): id is string => !!id);
    const members = await this.prisma.member.findMany({
      where: { id: { in: memberIds } },
      select: { id: true, firstName: true, lastName: true },
    });

    const memberMap = Object.fromEntries(members.map((m) => [m.id, m]));
    const church = await this.prisma.church.findUnique({
      where: { id: churchId },
      select: { name: true },
    });

    return codes.map((c) => ({
      ...c,
      evangelistName: c.isChurchWide
        ? church?.name ?? 'Church Team QR'
        : c.memberId && memberMap[c.memberId]
          ? `${memberMap[c.memberId].firstName} ${memberMap[c.memberId].lastName}`
          : 'Unknown',
    }));
  }
}
