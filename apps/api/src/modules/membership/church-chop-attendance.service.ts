import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  addDaysToDateOnly,
  formatChopMeetingDateOnly,
  isDateOnlyInInclusiveRange,
  parseChopMeetingDate,
  todayDateOnlyInTimeZone,
} from '../../common/church-chop-date';
import { AuthzDenialService } from '../../common/security/authz-denial.service';
import { SecurityAuditService } from '../../common/security/security-audit.service';
import { PrismaService } from '../../prisma/prisma.module';
import type {
  CreateChurchChopAttendanceDto,
  UpdateChurchChopAttendanceDto,
} from './dto/church-chop-attendance.dto';
import { canViewChopAttendanceAnalytics } from './chop-attendance-authz';
import { ChopSubmitAccessService } from './chop-submit-access.service';
import {
  CHOP_DATE_DENIED,
  CHOP_SUBMIT_FUTURE_DAYS,
  CHOP_SUBMIT_PAST_DAYS,
} from '../../common/church-chop-submit-bounds';

const CHURCH_STAFF_ROLES = ['ADMIN', 'PASTOR'] as const;
const MEMBER_SUBMIT_PAST_DAYS = CHOP_SUBMIT_PAST_DAYS;
const MEMBER_SUBMIT_FUTURE_DAYS = CHOP_SUBMIT_FUTURE_DAYS;
const STAFF_SUBMIT_PAST_DAYS = CHOP_SUBMIT_PAST_DAYS;
const STAFF_SUBMIT_FUTURE_DAYS = CHOP_SUBMIT_FUTURE_DAYS;

export type ChopAuthzContext = {
  route?: string;
  ip?: string | null;
};

export type ChurchChopAttendanceDto = {
  id: string;
  meetingDate: string;
  maleCount: number;
  femaleCount: number;
  childrenCount: number;
  testifiersCount: number;
  firstTimersCount: number;
  totalPresent: number;
  recordedBy: { id: string; firstName: string; lastName: string };
  createdAt: string;
  updatedAt: string;
};

@Injectable()
export class ChurchChopAttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly securityAudit: SecurityAuditService,
    private readonly authzDenial: AuthzDenialService,
    private readonly chopSubmitAccess: ChopSubmitAccessService,
  ) {}

  async getSubmitDefaults(
    churchId: string,
    userId: string,
    meetingDateOnly?: string,
    ctx?: ChopAuthzContext,
  ) {
    await this.chopSubmitAccess.assertCanUseChopModule(userId, churchId, ctx, 'chop_submit_defaults');
    const church = await this.prisma.church.findUnique({
      where: { id: churchId },
      select: { timezone: true },
    });
    const tz = church?.timezone?.trim() || 'UTC';
    const today = todayDateOnlyInTimeZone(tz);
    const dateOnly = meetingDateOnly?.trim() || today;
    try {
      parseChopMeetingDate(dateOnly);
    } catch {
      throw new BadRequestException('meetingDate must be YYYY-MM-DD');
    }
    const staff = await this.chopSubmitAccess.isChurchStaff(userId, churchId);
    if (!staff) {
      const minDate = addDaysToDateOnly(today, -1);
      return {
        today,
        minDate,
        maxDate: today,
        meetingDate: dateOnly,
        alreadyRecorded: false,
        existingId: null as string | null,
      };
    }
    const meetingDate = parseChopMeetingDate(dateOnly);
    const existing = await this.prisma.churchChopAttendance.findFirst({
      where: { churchId, meetingDate },
      select: { id: true },
    });
    const minDate = addDaysToDateOnly(today, -1);
    return {
      today,
      minDate,
      maxDate: today,
      meetingDate: dateOnly,
      alreadyRecorded: Boolean(existing),
      existingId: existing?.id ?? null,
    };
  }

  async list(
    churchId: string,
    opts: { from?: string; to?: string; limit?: number },
  ): Promise<ChurchChopAttendanceDto[]> {
    const limit = Math.min(366, Math.max(1, opts.limit ?? 120));
    const where: Prisma.ChurchChopAttendanceWhereInput = { churchId };
    if (opts.from || opts.to) {
      where.meetingDate = {};
      if (opts.from) {
        where.meetingDate.gte = this.parseMeetingDateOrThrow(opts.from, 'from');
      }
      if (opts.to) {
        where.meetingDate.lte = this.parseMeetingDateOrThrow(opts.to, 'to');
      }
    }
    const rows = await this.prisma.churchChopAttendance.findMany({
      where,
      orderBy: { meetingDate: 'desc' },
      take: limit,
      include: {
        recordedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    return rows.map((row) => this.toDto(row));
  }

  async create(
    churchId: string,
    userId: string,
    body: CreateChurchChopAttendanceDto,
  ): Promise<ChurchChopAttendanceDto> {
    await this.assertChurchStaff(userId, churchId, undefined, 'chop_create_staff_only');
    this.assertCountsPresent(body);
    const meetingDate = this.parseMeetingDateOrThrow(body.meetingDate, 'meetingDate');
    const dateOnly = formatChopMeetingDateOnly(meetingDate);
    await this.assertStaffSubmitDateAllowed(churchId, dateOnly);
    try {
      const row = await this.prisma.churchChopAttendance.create({
        data: {
          churchId,
          meetingDate,
          maleCount: body.maleCount,
          femaleCount: body.femaleCount,
          childrenCount: body.childrenCount,
          testifiersCount: body.testifiersCount,
          firstTimersCount: body.firstTimersCount,
          recordedByUserId: userId,
        },
        include: {
          recordedBy: { select: { id: true, firstName: true, lastName: true } },
        },
      });
      await this.securityAudit.append({
        churchId,
        actorId: userId,
        action: 'CHOP_ATTENDANCE_RECORDED',
        targetType: 'ChurchChopAttendance',
        targetId: row.id,
        metadata: { meetingDate: dateOnly },
      });
      return this.toDto(row);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException(
          'Attendance for this date is already recorded. Contact a church admin or pastor if figures need to be corrected.',
        );
      }
      throw err;
    }
  }

  async update(
    churchId: string,
    userId: string,
    id: string,
    body: UpdateChurchChopAttendanceDto,
    ctx?: ChopAuthzContext,
  ): Promise<ChurchChopAttendanceDto> {
    await this.assertChurchStaff(userId, churchId, ctx, 'chop_update');
    const existing = await this.prisma.churchChopAttendance.findFirst({
      where: { id, churchId },
    });
    if (!existing) {
      throw new NotFoundException('CHOP attendance record not found');
    }

    const nextCounts = {
      maleCount: body.maleCount ?? existing.maleCount,
      femaleCount: body.femaleCount ?? existing.femaleCount,
      childrenCount: body.childrenCount ?? existing.childrenCount,
      testifiersCount: body.testifiersCount ?? existing.testifiersCount,
      firstTimersCount: body.firstTimersCount ?? existing.firstTimersCount,
    };
    this.assertCountsPresent(nextCounts);

    const meetingDate =
      body.meetingDate != null
        ? this.parseMeetingDateOrThrow(body.meetingDate, 'meetingDate')
        : existing.meetingDate;
    if (body.meetingDate != null) {
      await this.assertStaffSubmitDateAllowed(
        churchId,
        formatChopMeetingDateOnly(meetingDate),
      );
    }

    try {
      const updated = await this.prisma.churchChopAttendance.updateMany({
        where: { id: existing.id, churchId },
        data: {
          meetingDate,
          ...nextCounts,
        },
      });
      if (updated.count !== 1) {
        throw new NotFoundException('CHOP attendance record not found');
      }
      const row = await this.prisma.churchChopAttendance.findFirst({
        where: { id: existing.id, churchId },
        include: {
          recordedBy: { select: { id: true, firstName: true, lastName: true } },
        },
      });
      if (!row) {
        throw new NotFoundException('CHOP attendance record not found');
      }
      await this.securityAudit.append({
        churchId,
        actorId: userId,
        action: 'CHOP_ATTENDANCE_UPDATED',
        targetType: 'ChurchChopAttendance',
        targetId: row.id,
        metadata: { meetingDate: formatChopMeetingDateOnly(row.meetingDate) },
      });
      return this.toDto(row);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Another record already exists for that date.');
      }
      throw err;
    }
  }

  async assertCanViewAnalytics(
    userId: string,
    churchId: string,
    ctx?: ChopAuthzContext,
  ): Promise<void> {
    const allowed = await canViewChopAttendanceAnalytics(this.prisma, userId, churchId);
    if (allowed) return;
    this.deny(userId, churchId, ctx, 'chop_analytics');
    throw new ForbiddenException('Not allowed');
  }

  private deny(
    actorId: string,
    churchId: string,
    ctx: ChopAuthzContext | undefined,
    reason: string,
  ) {
    this.authzDenial.recordDenial({
      actorId,
      churchId,
      ip: ctx?.ip ?? null,
      route: ctx?.route,
      reason,
      gate: 'chop_attendance',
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
    firstTimersCount?: number;
  }) {
    const total =
      counts.maleCount + counts.femaleCount + counts.childrenCount;
    if (total <= 0) {
      throw new BadRequestException(
        'At least one of male, female, or children count must be greater than zero.',
      );
    }
    if (
      counts.testifiersCount != null &&
      counts.testifiersCount > total
    ) {
      throw new BadRequestException('Testifiers cannot exceed total present.');
    }
  }

  private async assertMemberSubmitDateAllowed(churchId: string, dateOnly: string) {
    await this.assertSubmitDateInRange(churchId, dateOnly, {
      pastDays: MEMBER_SUBMIT_PAST_DAYS,
      futureDays: MEMBER_SUBMIT_FUTURE_DAYS,
      audience: 'Members',
    });
  }

  private async assertStaffSubmitDateAllowed(churchId: string, dateOnly: string) {
    await this.assertSubmitDateInRange(churchId, dateOnly, {
      pastDays: STAFF_SUBMIT_PAST_DAYS,
      futureDays: STAFF_SUBMIT_FUTURE_DAYS,
      audience: 'Staff',
    });
  }

  private async assertSubmitDateInRange(
    churchId: string,
    dateOnly: string,
    bounds: { pastDays: number; futureDays: number; audience: string },
  ) {
    const church = await this.prisma.church.findUnique({
      where: { id: churchId },
      select: { timezone: true },
    });
    const tz = church?.timezone?.trim() || 'UTC';
    const today = todayDateOnlyInTimeZone(tz);
    const min = addDaysToDateOnly(today, -bounds.pastDays);
    const max = addDaysToDateOnly(today, bounds.futureDays);
    if (!isDateOnlyInInclusiveRange(dateOnly, min, max)) {
      throw new BadRequestException(CHOP_DATE_DENIED);
    }
  }

  private async assertActiveChurchUser(
    userId: string,
    churchId: string,
    ctx?: ChopAuthzContext,
    reason = 'chop_active_user',
  ) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, churchId, isActive: true },
      select: { id: true },
    });
    if (!user) {
      this.deny(userId, churchId, ctx, reason);
      throw new ForbiddenException('Not allowed');
    }
  }

  private async assertChurchStaff(
    userId: string,
    churchId: string,
    ctx?: ChopAuthzContext,
    reason = 'chop_staff_only',
  ) {
    if (!(await this.isChurchStaff(userId, churchId))) {
      this.deny(userId, churchId, ctx, reason);
      throw new ForbiddenException('Only church admin or pastor can update CHOP attendance');
    }
  }

  private async isChurchStaff(userId: string, churchId: string): Promise<boolean> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, churchId, isActive: true },
      include: { roles: { include: { role: { select: { name: true } } } } },
    });
    if (!user) return false;
    return user.roles.some((r) =>
      CHURCH_STAFF_ROLES.includes(r.role.name as (typeof CHURCH_STAFF_ROLES)[number]),
    );
  }

  private toDto(row: {
    id: string;
    meetingDate: Date;
    maleCount: number;
    femaleCount: number;
    childrenCount: number;
    testifiersCount: number;
    firstTimersCount: number;
    createdAt: Date;
    updatedAt: Date;
    recordedBy: { id: string; firstName: string; lastName: string };
  }): ChurchChopAttendanceDto {
    const totalPresent = row.maleCount + row.femaleCount + row.childrenCount;
    return {
      id: row.id,
      meetingDate: formatChopMeetingDateOnly(row.meetingDate),
      maleCount: row.maleCount,
      femaleCount: row.femaleCount,
      childrenCount: row.childrenCount,
      testifiersCount: row.testifiersCount,
      firstTimersCount: row.firstTimersCount,
      totalPresent,
      recordedBy: row.recordedBy,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listDailySeries(churchId: string, since: Date) {
    return this.prisma.churchChopAttendance.findMany({
      where: { churchId, meetingDate: { gte: since } },
      orderBy: { meetingDate: 'asc' },
      select: {
        meetingDate: true,
        maleCount: true,
        femaleCount: true,
        childrenCount: true,
        testifiersCount: true,
        firstTimersCount: true,
      },
    });
  }

  async chartSeries(churchId: string, weeks = 8) {
    const bounded = Math.min(52, Math.max(1, weeks));
    const since = new Date();
    since.setDate(since.getDate() - bounded * 7);
    const rows = await this.listDailySeries(churchId, since);
    const chopWeeks = rows.map((row) => {
      const total = row.maleCount + row.femaleCount + row.childrenCount;
      return {
        period: row.meetingDate.toISOString(),
        total,
        male: row.maleCount,
        female: row.femaleCount,
        boys: row.childrenCount,
        girls: 0,
      };
    });
    if (!chopWeeks.length) {
      return [];
    }
    return [
      {
        serviceUnitId: 'church-chop',
        serviceUnitName: 'Morning Prayer (CHOP)',
        departmentCode: 'CHOP' as const,
        weeks: chopWeeks,
      },
    ];
  }
}