import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChurchChopPoolSubmissionStatus, Prisma } from '@prisma/client';
import {
  addDaysToDateOnly,
  formatChopMeetingDateOnly,
  isDateOnlyInInclusiveRange,
  parseChopMeetingDate,
  todayDateOnlyInTimeZone,
} from '../../common/church-chop-date';
import {
  CHOP_DATE_DENIED,
  CHOP_SUBMIT_FUTURE_DAYS,
  CHOP_SUBMIT_PAST_DAYS,
} from '../../common/church-chop-submit-bounds';
import { AuthzDenialService } from '../../common/security/authz-denial.service';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import { PrismaService } from '../../prisma/prisma.module';
import { EmailAdapter } from '../notifications/adapters/email.adapter';
import { findOneAdminAndOnePastor } from '../notifications/report-digest.util';
import { hashChopDeviceKey } from './chop-device-key';
import { ChopSubmitAccessService } from './chop-submit-access.service';
import type { ChopAuthzContext } from './church-chop-attendance.service';
import type {
  AcceptChurchChopPoolSubmissionDto,
  CreateChurchChopPoolSubmissionDto,
  DeclineChurchChopPoolSubmissionDto,
} from './dto/church-chop-pool.dto';

const DEVICE_COOLDOWN_MS = 12 * 60 * 60 * 1000;
/** Cap decline-and-resubmit loops flooding the inbox. */
const MAX_POOL_ROWS_PER_MEMBER_PER_DAY = 12;
const STAFF_SUBMIT_PAST_DAYS = CHOP_SUBMIT_PAST_DAYS;
const STAFF_SUBMIT_FUTURE_DAYS = CHOP_SUBMIT_FUTURE_DAYS;
const MEMBER_SUBMIT_PAST_DAYS = CHOP_SUBMIT_PAST_DAYS;
const MEMBER_SUBMIT_FUTURE_DAYS = CHOP_SUBMIT_FUTURE_DAYS;
const DIGEST_HOUR_LOCAL = 7;

export type ChurchChopPoolSubmissionDto = {
  id: string;
  meetingDate: string;
  maleCount: number;
  femaleCount: number;
  childrenCount: number;
  testifiersCount: number;
  firstTimersCount: number;
  totalPresent: number;
  status: ChurchChopPoolSubmissionStatus;
  submittedBy: { id: string; firstName: string; lastName: string };
  reviewedAt: string | null;
  createdAt: string;
};

@Injectable()
export class ChurchChopPoolService {
  private readonly digestSent = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly securityAudit: SecurityAuditService,
    private readonly authzDenial: AuthzDenialService,
    private readonly chopSubmitAccess: ChopSubmitAccessService,
    private readonly email: EmailAdapter,
  ) {}

  async canSubmit(churchId: string, userId: string): Promise<boolean> {
    try {
      await this.chopSubmitAccess.assertCanUseChopModule(userId, churchId);
      if (await this.chopSubmitAccess.isChurchStaff(userId, churchId)) return false;
      return true;
    } catch {
      return false;
    }
  }

  async canReview(userId: string, churchId: string): Promise<boolean> {
    return this.chopSubmitAccess.isChurchStaff(userId, churchId);
  }

  async pendingCount(churchId: string, userId: string, ctx?: ChopAuthzContext): Promise<number> {
    await this.assertChurchStaff(userId, churchId, ctx, 'chop_pool_pending');
    return this.prisma.churchChopAttendancePoolSubmission.count({
      where: { churchId, status: ChurchChopPoolSubmissionStatus.PENDING },
    });
  }

  async list(
    churchId: string,
    userId: string,
    opts: { status?: ChurchChopPoolSubmissionStatus; limit?: number },
    ctx?: ChopAuthzContext,
  ): Promise<ChurchChopPoolSubmissionDto[]> {
    await this.assertChurchStaff(userId, churchId, ctx, 'chop_pool_list');
    const limit = Math.min(200, Math.max(1, opts.limit ?? 50));
    const where: Prisma.ChurchChopAttendancePoolSubmissionWhereInput = { churchId };
    if (opts.status) where.status = opts.status;
    const rows = await this.prisma.churchChopAttendancePoolSubmission.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      take: limit,
      include: {
        submittedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    return rows.map((row) => this.toDto(row));
  }

  async submit(
    churchId: string,
    userId: string,
    body: CreateChurchChopPoolSubmissionDto,
    ctx?: ChopAuthzContext,
  ): Promise<{ message: string }> {
    await this.chopSubmitAccess.assertCanUseChopModule(userId, churchId, ctx);
    if (await this.chopSubmitAccess.isChurchStaff(userId, churchId)) {
      this.deny(userId, churchId, ctx, 'chop_pool_staff_use_official');
      throw new ForbiddenException('Church admin and pastor should publish via the review inbox or official register.');
    }
    this.assertCountsPresent(body);
    const meetingDate = this.parseMeetingDateOrThrow(body.meetingDate, 'meetingDate');
    const dateOnly = formatChopMeetingDateOnly(meetingDate);
    await this.assertMemberSubmitDateAllowed(churchId, dateOnly);

    const deviceKeyHash = hashChopDeviceKey(churchId, body.deviceKey);
    const church = await this.prisma.church.findUnique({
      where: { id: churchId },
      select: { timezone: true },
    });
    const tz = church?.timezone?.trim() || 'UTC';
    const today = todayDateOnlyInTimeZone(tz);
    const dayStart = parseChopMeetingDate(today);
    const dayEnd = addDaysToDateOnly(today, 1);
    const dayEndDate = parseChopMeetingDate(dayEnd);

    const memberDayCount = await this.prisma.churchChopAttendancePoolSubmission.count({
      where: {
        churchId,
        submittedByUserId: userId,
        status: { in: [ChurchChopPoolSubmissionStatus.PENDING, ChurchChopPoolSubmissionStatus.ACCEPTED] },
        createdAt: { gte: dayStart, lt: dayEndDate },
      },
    });
    if (memberDayCount > 0) {
      throw new BadRequestException(
        'You have already submitted a morning prayer proposal today. Try again tomorrow or after admin review.',
      );
    }

    const anyTodayCount = await this.prisma.churchChopAttendancePoolSubmission.count({
      where: {
        churchId,
        submittedByUserId: userId,
        createdAt: { gte: dayStart, lt: dayEndDate },
      },
    });
    if (anyTodayCount >= MAX_POOL_ROWS_PER_MEMBER_PER_DAY) {
      throw new BadRequestException('Daily submission limit reached. Try again tomorrow.');
    }

    const since = new Date(Date.now() - DEVICE_COOLDOWN_MS);
    const deviceRecent = await this.prisma.churchChopAttendancePoolSubmission.findFirst({
      where: {
        churchId,
        deviceKeyHash,
        status: { in: [ChurchChopPoolSubmissionStatus.PENDING, ChurchChopPoolSubmissionStatus.ACCEPTED] },
        createdAt: { gte: since },
      },
      select: { id: true },
    });
    if (deviceRecent) {
      throw new BadRequestException(
        'This device already sent a proposal in the last 12 hours. You can submit again after that window, or after a declined entry.',
      );
    }

    const row = await this.prisma.churchChopAttendancePoolSubmission.create({
      data: {
        churchId,
        meetingDate,
        maleCount: body.maleCount,
        femaleCount: body.femaleCount,
        childrenCount: body.childrenCount,
        testifiersCount: body.testifiersCount,
        firstTimersCount: body.firstTimersCount,
        submittedByUserId: userId,
        deviceKeyHash,
      },
    });

    await this.securityAudit.append({
      churchId,
      actorId: userId,
      action: 'CHOP_POOL_SUBMITTED',
      targetType: 'ChurchChopAttendancePoolSubmission',
      targetId: row.id,
      ip: ctx?.ip ?? null,
      metadata: { meetingDate: dateOnly },
    });

    return {
      message: 'Sent for church verification. An admin or pastor will review your proposal.',
    };
  }

  async accept(
    churchId: string,
    userId: string,
    id: string,
    body: AcceptChurchChopPoolSubmissionDto,
    ctx?: ChopAuthzContext,
  ) {
    await this.assertChurchStaff(userId, churchId, ctx, 'chop_pool_accept');
    const submission = await this.prisma.churchChopAttendancePoolSubmission.findFirst({
      where: { id, churchId },
    });
    if (!submission) {
      throw new NotFoundException('Pool submission not found');
    }
    const meetingDate =
      body.meetingDate != null
        ? this.parseMeetingDateOrThrow(body.meetingDate, 'meetingDate')
        : submission.meetingDate;
    const counts = {
      maleCount: body.maleCount ?? submission.maleCount,
      femaleCount: body.femaleCount ?? submission.femaleCount,
      childrenCount: body.childrenCount ?? submission.childrenCount,
      testifiersCount: body.testifiersCount ?? submission.testifiersCount,
      firstTimersCount: body.firstTimersCount ?? submission.firstTimersCount,
    };
    this.assertCountsPresent(counts);
    const dateOnly = formatChopMeetingDateOnly(meetingDate);
    await this.assertStaffSubmitDateAllowed(churchId, dateOnly);

    const reviewedAt = new Date();
    const claimed = await this.prisma.churchChopAttendancePoolSubmission.updateMany({
      where: { id: submission.id, churchId, status: ChurchChopPoolSubmissionStatus.PENDING },
      data: {
        status: ChurchChopPoolSubmissionStatus.ACCEPTED,
        reviewedByUserId: userId,
        reviewedAt,
        meetingDate,
        ...counts,
      },
    });
    if (claimed.count !== 1) {
      throw new ConflictException('Proposal was already reviewed.');
    }

    const existingOfficial = await this.prisma.churchChopAttendance.findFirst({
      where: { churchId, meetingDate },
      select: { id: true },
    });

    let official;
    if (existingOfficial) {
      const updated = await this.prisma.churchChopAttendance.updateMany({
        where: { id: existingOfficial.id, churchId },
        data: { ...counts, recordedByUserId: userId, meetingDate },
      });
      if (updated.count !== 1) {
        throw new NotFoundException('CHOP attendance record not found');
      }
      official = await this.prisma.churchChopAttendance.findFirst({
        where: { id: existingOfficial.id, churchId },
      });
      if (!official) {
        throw new NotFoundException('CHOP attendance record not found');
      }
    } else {
      official = await this.prisma.churchChopAttendance.create({
        data: {
          churchId,
          meetingDate,
          ...counts,
          recordedByUserId: userId,
        },
      });
    }

    await this.securityAudit.append({
      churchId,
      actorId: userId,
      action: 'CHOP_POOL_ACCEPTED',
      targetType: 'ChurchChopAttendancePoolSubmission',
      targetId: submission.id,
      ip: ctx?.ip ?? null,
      metadata: { meetingDate: dateOnly, officialId: official.id },
    });
    await this.securityAudit.append({
      churchId,
      actorId: userId,
      action: existingOfficial ? 'CHOP_ATTENDANCE_UPDATED' : 'CHOP_ATTENDANCE_RECORDED',
      targetType: 'ChurchChopAttendance',
      targetId: official.id,
      ip: ctx?.ip ?? null,
      metadata: { meetingDate: dateOnly, source: 'chop_pool' },
    });

    return { submissionId: submission.id, officialId: official.id, meetingDate: dateOnly };
  }

  async decline(
    churchId: string,
    userId: string,
    id: string,
    body: DeclineChurchChopPoolSubmissionDto,
    ctx?: ChopAuthzContext,
  ) {
    await this.assertChurchStaff(userId, churchId, ctx, 'chop_pool_decline');
    const submission = await this.prisma.churchChopAttendancePoolSubmission.findFirst({
      where: { id, churchId },
    });
    if (!submission) {
      throw new NotFoundException('Pool submission not found');
    }
    if (submission.status === ChurchChopPoolSubmissionStatus.DECLINED) {
      return { id, status: ChurchChopPoolSubmissionStatus.DECLINED };
    }
    if (submission.status !== ChurchChopPoolSubmissionStatus.PENDING) {
      throw new BadRequestException('Only pending proposals can be declined.');
    }

    const declined = await this.prisma.churchChopAttendancePoolSubmission.updateMany({
      where: { id, churchId, status: ChurchChopPoolSubmissionStatus.PENDING },
      data: {
        status: ChurchChopPoolSubmissionStatus.DECLINED,
        reviewedByUserId: userId,
        reviewedAt: new Date(),
        declineReason: body.declineReason?.trim() || null,
      },
    });
    if (declined.count !== 1) {
      throw new ConflictException('Proposal was already reviewed.');
    }

    await this.securityAudit.append({
      churchId,
      actorId: userId,
      action: 'CHOP_POOL_DECLINED',
      targetType: 'ChurchChopAttendancePoolSubmission',
      targetId: id,
      ip: ctx?.ip ?? null,
    });

    return { id, status: ChurchChopPoolSubmissionStatus.DECLINED };
  }

  /** Daily digest at 07:00 church local time when pending &gt; 0. */
  async runDueDigests(now = new Date()) {
    const churches = await this.prisma.church.findMany({
      where: { isActive: true },
      select: { id: true, name: true, timezone: true },
    });
    let sent = 0;
    for (const church of churches) {
      const tz = church.timezone?.trim() || 'UTC';
      if (!this.isChurchLocalHour(now, tz, DIGEST_HOUR_LOCAL)) continue;
      const dateKey = this.churchDateKey(now, tz);
      const slotKey = `${church.id}:${dateKey}`;
      if (this.digestSent.has(slotKey)) continue;
      const pending = await this.prisma.churchChopAttendancePoolSubmission.count({
        where: { churchId: church.id, status: ChurchChopPoolSubmissionStatus.PENDING },
      });
      if (pending === 0) continue;
      const didSend = await this.sendDigestEmail(church.id, church.name, pending);
      if (didSend) {
        this.digestSent.add(slotKey);
        sent++;
      }
    }
    return { churches: churches.length, sent };
  }

  private async sendDigestEmail(churchId: string, churchName: string, pending: number): Promise<boolean> {
    const recipients = await findOneAdminAndOnePastor(this.prisma, churchId);
    if (recipients.length === 0) return false;

    const subject = `${churchName} — ${pending} CHOP proposal${pending === 1 ? '' : 's'} awaiting review`;
    const body = `${pending} morning prayer attendance proposal(s) are waiting in the CHOP review inbox. Sign in to verify, accept, or decline entries.`;

    for (const recipient of recipients) {
      await this.email.send({
        to: recipient.email,
        subject,
        body,
        churchId,
        purpose: 'reports',
      });
      await this.prisma.notification.create({
        data: {
          churchId,
          userId: recipient.id,
          title: subject,
          body: body.slice(0, 2000),
          type: 'SYSTEM',
          data: { chopPoolDigest: true, pending } as Prisma.InputJsonValue,
        },
      });
    }
    return true;
  }

  private churchDateKey(now: Date, timeZone: string): string {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    } catch {
      return now.toISOString().slice(0, 10);
    }
  }

  private isChurchLocalHour(now: Date, timeZone: string, hour: number): boolean {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(now);
      const h = parseInt(parts.find((p) => p.type === 'hour')?.value ?? '', 10);
      const m = parseInt(parts.find((p) => p.type === 'minute')?.value ?? '', 10);
      return h === hour && m < 15;
    } catch {
      return false;
    }
  }

  private async assertStaffSubmitDateAllowed(churchId: string, dateOnly: string) {
    const church = await this.prisma.church.findUnique({
      where: { id: churchId },
      select: { timezone: true },
    });
    const tz = church?.timezone?.trim() || 'UTC';
    const today = todayDateOnlyInTimeZone(tz);
    const min = addDaysToDateOnly(today, -STAFF_SUBMIT_PAST_DAYS);
    const max = addDaysToDateOnly(today, STAFF_SUBMIT_FUTURE_DAYS);
    if (!isDateOnlyInInclusiveRange(dateOnly, min, max)) {
      throw new BadRequestException(CHOP_DATE_DENIED);
    }
  }

  private async assertChurchStaff(
    userId: string,
    churchId: string,
    ctx?: ChopAuthzContext,
    reason = 'chop_pool_staff_only',
  ) {
    if (!(await this.chopSubmitAccess.isChurchStaff(userId, churchId))) {
      this.deny(userId, churchId, ctx, reason);
      throw new ForbiddenException('Only church admin or pastor can review CHOP proposals');
    }
  }

  private deny(actorId: string, churchId: string, ctx: ChopAuthzContext | undefined, reason: string) {
    this.authzDenial.recordDenial({
      actorId,
      churchId,
      ip: ctx?.ip ?? null,
      route: ctx?.route,
      reason,
      gate: 'chop_pool',
    });
  }

  private parseMeetingDateOrThrow(value: string, field: string): Date {
    try {
      return parseChopMeetingDate(value);
    } catch {
      throw new BadRequestException(`${field} must be YYYY-MM-DD`);
    }
  }

  private assertCountsPresent(counts: {
    maleCount: number;
    femaleCount: number;
    childrenCount: number;
    testifiersCount?: number;
  }) {
    const total = counts.maleCount + counts.femaleCount + counts.childrenCount;
    if (total <= 0) {
      throw new BadRequestException(
        'At least one of male, female, or children count must be greater than zero.',
      );
    }
    if (counts.testifiersCount != null && counts.testifiersCount > total) {
      throw new BadRequestException('Testifiers cannot exceed total present.');
    }
  }

  private async assertMemberSubmitDateAllowed(churchId: string, dateOnly: string) {
    const church = await this.prisma.church.findUnique({
      where: { id: churchId },
      select: { timezone: true },
    });
    const tz = church?.timezone?.trim() || 'UTC';
    const today = todayDateOnlyInTimeZone(tz);
    const min = addDaysToDateOnly(today, -MEMBER_SUBMIT_PAST_DAYS);
    const max = addDaysToDateOnly(today, MEMBER_SUBMIT_FUTURE_DAYS);
    if (!isDateOnlyInInclusiveRange(dateOnly, min, max)) {
      throw new BadRequestException(CHOP_DATE_DENIED);
    }
  }

  private toDto(row: {
    id: string;
    meetingDate: Date;
    maleCount: number;
    femaleCount: number;
    childrenCount: number;
    testifiersCount: number;
    firstTimersCount: number;
    status: ChurchChopPoolSubmissionStatus;
    reviewedAt: Date | null;
    createdAt: Date;
    submittedBy: { id: string; firstName: string; lastName: string };
  }): ChurchChopPoolSubmissionDto {
    return {
      id: row.id,
      meetingDate: formatChopMeetingDateOnly(row.meetingDate),
      maleCount: row.maleCount,
      femaleCount: row.femaleCount,
      childrenCount: row.childrenCount,
      testifiersCount: row.testifiersCount,
      firstTimersCount: row.firstTimersCount,
      totalPresent: row.maleCount + row.femaleCount + row.childrenCount,
      status: row.status,
      submittedBy: row.submittedBy,
      reviewedAt: row.reviewedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}