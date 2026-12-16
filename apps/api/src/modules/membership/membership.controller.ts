import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request } from 'express';
import { clientIpFromRequest } from '../auth/auth-client-ip.util';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { MemberRoleType, MemberStatus } from '@prisma/client';
import { AttendanceScope, ClassEnrollmentStatus } from '@prisma/client';
import type { Response } from 'express';
import { MembershipService } from './membership.service';
import { MembershipAccessService } from './membership-access.service';
import { PrismaService } from '../../prisma/prisma.service';
import { MembershipConfigService } from './membership-config.service';
import { MembershipActivityService } from './membership-activity.service';
import { MembershipClassesService } from './membership-classes.service';
import { MembershipAttendanceService } from './membership-attendance.service';
import { MembershipTimelineService } from './membership-timeline.service';
import { MembershipAnalyticsService } from './membership-analytics.service';
import { parseMembershipAnalyticsQuery } from './membership-analytics-query';
import { MembershipCelebrationsService } from './membership-celebrations.service';
import { MembershipFamilyMapService } from './membership-family-map.service';
import { MemberPrivacyService } from '../member-privacy/member-privacy.service';
import { AuthUser, ChurchId, CurrentUser } from '../auth/current-user.decorator';
import { MemberAdmin, MemberCreate, Roles } from '../auth/decorators';
import { ChurchChopAttendanceService } from './church-chop-attendance.service';
import { ChurchChopPoolService } from './church-chop-pool.service';
import { ChurchContactIdentityService } from '../../common/identity/church-contact-identity.service';
import { ContactIdentityProbeService } from '../../common/identity/contact-identity-probe.service';
import { CONTACT_IDENTITY_EXISTS_MESSAGE } from '@church-hub/shared-types';
import {
  assertContactIdentityExcludeAllowed,
  MAX_CONTACT_IDENTITY_CHECK_EMAILS,
  normalizeChurchContactEmail,
  normalizeChurchContactPhone,
} from '../../common/identity/church-contact-identity.util';
import {
  CreateChurchChopAttendanceDto,
  UpdateChurchChopAttendanceDto,
} from './dto/church-chop-attendance.dto';
import {
  AcceptChurchChopPoolSubmissionDto,
  CreateChurchChopPoolSubmissionDto,
  DeclineChurchChopPoolSubmissionDto,
} from './dto/church-chop-pool.dto';

@ApiTags('membership')
@ApiBearerAuth()
@Controller('membership')
export class MembershipController {
  constructor(
    private readonly membershipService: MembershipService,
    private readonly membershipConfig: MembershipConfigService,
    private readonly membershipActivity: MembershipActivityService,
    private readonly membershipClasses: MembershipClassesService,
    private readonly membershipAttendance: MembershipAttendanceService,
    private readonly membershipTimeline: MembershipTimelineService,
    private readonly membershipAnalytics: MembershipAnalyticsService,
    private readonly membershipCelebrations: MembershipCelebrationsService,
    private readonly membershipFamilyMap: MembershipFamilyMapService,
    private readonly memberPrivacy: MemberPrivacyService,
    private readonly churchChopAttendance: ChurchChopAttendanceService,
    private readonly churchChopPool: ChurchChopPoolService,
    private readonly contactIdentity: ChurchContactIdentityService,
    private readonly membershipAccess: MembershipAccessService,
    private readonly contactProbes: ContactIdentityProbeService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('contact-identity/check')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Check whether email or phone is already on file (one member, one email, one phone)',
  })
  async checkContactIdentity(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('email') email?: string | string[],
    @Query('phone') phone?: string,
    @Query('excludeMemberId', new ParseUUIDPipe({ optional: true })) excludeMemberId?: string,
    @Query('excludeUserId', new ParseUUIDPipe({ optional: true })) excludeUserId?: string,
  ) {
    const rawEmails = Array.isArray(email) ? email : email ? [email] : [];
    if (rawEmails.length > MAX_CONTACT_IDENTITY_CHECK_EMAILS) {
      throw new BadRequestException(
        `At most ${MAX_CONTACT_IDENTITY_CHECK_EMAILS} emails can be checked at once`,
      );
    }
    const emailList = rawEmails
      .map((e) => normalizeChurchContactEmail(e))
      .filter(Boolean) as string[];
    const phoneNorm = normalizeChurchContactPhone(phone);
    if (emailList.length === 0 && !phoneNorm) {
      return { available: true, message: null };
    }

    const canManage = await this.membershipAccess.canManageMembers(user.userId, churchId);
    await assertContactIdentityExcludeAllowed(
      this.prisma,
      churchId,
      user.userId,
      canManage,
      { excludeMemberId, excludeUserId },
    );

    const conflicts = await this.contactIdentity.findConflicts(churchId, {
      emails: emailList,
      phones: phoneNorm ? [phoneNorm] : [],
      excludeMemberId,
      excludeUserId,
    });
    return {
      available: conflicts.length === 0,
      message: conflicts.length > 0 ? CONTACT_IDENTITY_EXISTS_MESSAGE : null,
    };
  }

  @Get('catalog')
  getCatalog() {
    return this.membershipService.getCatalog();
  }

  @Get('stats')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  @ApiOperation({ summary: 'Membership counts by status (leadership)' })
  getStats(@ChurchId() churchId: string) {
    return this.membershipService.getStats(churchId);
  }

  @Get('members/lookup')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Look up a congregant by email or phone (Pastor / Admin)' })
  async lookupMemberByContact(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
    @Query('email') email?: string,
    @Query('phone') phone?: string,
  ) {
    const canView = await this.membershipAccess.canViewMembershipDirectory(user.userId, churchId);
    if (!canView) {
      throw new ForbiddenException('Church admin or pastor access required');
    }
    const emailNorm = email ? normalizeChurchContactEmail(email) : undefined;
    const phoneNorm = phone ? normalizeChurchContactPhone(phone) : undefined;
    if (!emailNorm && !phoneNorm) {
      throw new BadRequestException('Provide a valid email or phone to look up');
    }
    const ip = clientIpFromRequest(req);
    this.contactProbes.recordProbe({
      churchId,
      ip,
      route: 'membership/members/lookup',
    });
    return this.membershipService.lookupMemberByContact(
      user,
      churchId,
      { email: emailNorm ?? undefined, phone: phoneNorm ?? undefined },
      ip,
    );
  }

  @Get('members')
  @Roles('ADMIN', 'PASTOR')
  @ApiOperation({ summary: 'List church members (Church Admin / Pastor only)' })
  listMembers(
    @ChurchId() churchId: string,
    @Query('status') status?: MemberStatus,
    @Query('search') search?: string,
    @Query('role') role?: MemberRoleType,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    if (page || limit) {
      const pageNum = Math.max(1, parseInt(page ?? '1', 10) || 1);
      const limitNum = Math.min(100, Math.max(1, parseInt(limit ?? '25', 10) || 25));
      return this.membershipService.listMembersPaginated(churchId, {
        status,
        search,
        role,
        page: pageNum,
        limit: limitNum,
      });
    }
    return this.membershipService.listMembers(churchId, { status, search, role });
  }

  @Get('members/:id')
  @Roles('ADMIN', 'PASTOR')
  getMember(@ChurchId() churchId: string, @Param('id') id: string) {
    return this.membershipService.getMember(churchId, id);
  }

  @Post('members')
  @MemberCreate()
  async createMember(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: Record<string, unknown>,
  ) {
    const viewer = await this.memberPrivacy.resolveViewerFromDb(user, churchId);
    const sanitized = this.memberPrivacy.sanitizeOpsMemberWritePayload(viewer, {
      ...body,
      startOnboarding: body.startOnboarding ?? false,
    });
    const created = await this.membershipService.createMember(
      churchId,
      sanitized as Parameters<MembershipService['createMember']>[1],
    );
    return this.memberPrivacy.projectMember(
      churchId,
      viewer,
      created as unknown as Record<string, unknown>,
    );
  }

  @Patch('members/:id')
  @MemberAdmin()
  updateMember(
    @ChurchId() churchId: string,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.membershipService.updateMember(
      churchId,
      id,
      body as Parameters<MembershipService['updateMember']>[2],
      user.userId,
    );
  }

  @Get('members-trash')
  @Roles('ADMIN', 'PASTOR')
  @ApiOperation({ summary: 'List soft-deleted members (Admin / Pastor trash)' })
  listDeletedMembers(@ChurchId() churchId: string) {
    return this.membershipService.listDeletedMembers(churchId);
  }

  @Post('members/:id/restore')
  @Roles('ADMIN', 'PASTOR')
  @ApiOperation({ summary: 'Restore a soft-deleted member (Admin / Pastor)' })
  restoreMember(
    @ChurchId() churchId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.membershipService.restoreMember(churchId, id, user.userId);
  }

  @Delete('members/:id')
  @Roles('ADMIN', 'PASTOR')
  @ApiOperation({ summary: 'Soft-delete a member record (Admin or Pastor only)' })
  deleteMember(
    @ChurchId() churchId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.membershipService.deleteMember(churchId, id, user.userId);
  }

  @Patch('members/:id/status')
  @MemberAdmin()
  setStatus(
    @ChurchId() churchId: string,
    @Param('id') id: string,
    @Body() body: { status: MemberStatus },
    @CurrentUser() user: AuthUser,
  ) {
    return this.membershipService.setStatus(churchId, id, body.status, user.userId);
  }

  @Post('members/:id/status/advance')
  @MemberAdmin()
  advanceStatus(
    @ChurchId() churchId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.membershipService.advanceStatus(churchId, id, user.userId);
  }

  @Patch('members/:id/onboarding')
  @MemberAdmin()
  saveOnboarding(
    @ChurchId() churchId: string,
    @Param('id') id: string,
    @Body() body: { step: number; data?: Record<string, unknown> },
  ) {
    return this.membershipService.saveOnboardingStep(
      churchId,
      id,
      body.step,
      (body.data ?? {}) as Parameters<MembershipService['saveOnboardingStep']>[3],
    );
  }

  @Post('members/:id/onboarding/complete')
  @MemberAdmin()
  completeOnboarding(
    @ChurchId() churchId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.membershipService.completeOnboarding(churchId, id, user.userId);
  }

  @Get('families')
  @Roles('ADMIN', 'PASTOR')
  @ApiOperation({ summary: 'List families (Church Admin / Pastor only)' })
  listFamilies(
    @ChurchId() churchId: string,
    @Query('search') search?: string,
    @Query('serviceUnitId') serviceUnitId?: string,
  ) {
    return this.membershipService.listFamilies(churchId, { search, serviceUnitId });
  }

  @Post('families')
  @MemberCreate()
  createFamily(
    @ChurchId() churchId: string,
    @Body()
    body: {
      name: string;
      headMemberId?: string;
      address?: string;
      address2?: string;
      city?: string;
      state?: string;
      zip?: string;
      country?: string;
      homePhone?: string;
      email?: string;
      homeCell?: string;
      specialOccasion?: string;
      specialOccasionDate?: string;
      customFields?: Record<string, string | boolean | null>;
      propertyIds?: string[];
    },
    @CurrentUser() user: AuthUser,
  ) {
    const { name, headMemberId, ...rest } = body;
    return this.membershipService.createFamily(
      churchId,
      name,
      headMemberId,
      user.userId,
      rest,
    );
  }

  @Post('members/:id/family')
  @MemberAdmin()
  linkFamily(
    @ChurchId() churchId: string,
    @Param('id') memberId: string,
    @Body() body: { familyId: string },
    @CurrentUser() user: AuthUser,
  ) {
    return this.membershipService.linkFamilyMember(
      churchId,
      memberId,
      body.familyId,
      user.userId,
    );
  }

  @Post('members/:parentId/guardian')
  @MemberAdmin()
  linkGuardian(
    @ChurchId() churchId: string,
    @Param('parentId') parentId: string,
    @Body() body: { childId: string; relation?: string },
    @CurrentUser() user: AuthUser,
  ) {
    return this.membershipService.linkParentGuardian(
      churchId,
      parentId,
      body.childId,
      body.relation,
      user.userId,
    );
  }

  @Delete('members/:parentId/guardian/:childId')
  @Roles('ADMIN', 'PASTOR')
  removeGuardian(
    @ChurchId() churchId: string,
    @Param('parentId') parentId: string,
    @Param('childId') childId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.membershipService.removeParentGuardianLink(
      churchId,
      parentId,
      childId,
      user.userId,
    );
  }

  @Get('families/:id')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  getFamily(
    @ChurchId() churchId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.membershipService.getFamilyForViewer(churchId, id, user);
  }

  @Patch('families/:id')
  @MemberAdmin()
  updateFamily(
    @ChurchId() churchId: string,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.membershipService.updateFamily(
      churchId,
      id,
      body as Parameters<MembershipService['updateFamily']>[2],
    );
  }

  @Get('members/:id/timeline')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  getMemberTimeline(@ChurchId() churchId: string, @Param('id') id: string) {
    return this.membershipTimeline.getMemberTimeline(churchId, id);
  }

  @Get('members/:id/activity')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  async listMemberActivity(
    @ChurchId() churchId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    const viewer = await this.memberPrivacy.resolveViewerFromDb(user, churchId);
    return this.membershipActivity.listForMember(churchId, id, 50, {
      includeActorEmail: viewer.isLeadership,
    });
  }

  @Get('class-enrollments')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  listClassEnrollments(
    @ChurchId() churchId: string,
    @Query('memberId') memberId?: string,
    @Query('classDefinitionId') classDefinitionId?: string,
    @Query('status') status?: ClassEnrollmentStatus,
  ) {
    return this.membershipClasses.listEnrollments(churchId, {
      memberId,
      classDefinitionId,
      status,
    });
  }

  @Post('class-enrollments')
  @MemberAdmin()
  enrollClass(
    @ChurchId() churchId: string,
    @Body()
    body: {
      memberId: string;
      classDefinitionId: string;
      notes?: string;
      status?: ClassEnrollmentStatus;
    },
    @CurrentUser() user: AuthUser,
  ) {
    return this.membershipClasses.enroll(churchId, body, user.userId);
  }

  @Patch('class-enrollments/:id')
  @MemberAdmin()
  updateClassEnrollment(
    @ChurchId() churchId: string,
    @Param('id') id: string,
    @Body() body: { status?: ClassEnrollmentStatus; notes?: string },
    @CurrentUser() user: AuthUser,
  ) {
    return this.membershipClasses.updateEnrollment(churchId, id, body, user.userId);
  }

  @Get('attendance')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  listAttendance(
    @ChurchId() churchId: string,
    @Query('memberId') memberId?: string,
    @Query('familyId') familyId?: string,
    @Query('churchServiceId') churchServiceId?: string,
    @Query('serviceUnitId') serviceUnitId?: string,
    @Query('scope') scope?: AttendanceScope,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.membershipAttendance.list(churchId, {
      memberId,
      familyId,
      churchServiceId,
      serviceUnitId,
      scope,
      from,
      to,
    });
  }

  @Post('attendance')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  recordAttendance(
    @ChurchId() churchId: string,
    @Body()
    body: {
      memberId: string;
      scope: AttendanceScope;
      serviceDate: string;
      present?: boolean;
      churchServiceId?: string;
      serviceUnitId?: string;
      notes?: string;
    },
    @CurrentUser() user: AuthUser,
  ) {
    return this.membershipAttendance.recordOne(churchId, body, user.userId);
  }

  @Post('attendance/bulk')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  recordAttendanceBulk(
    @ChurchId() churchId: string,
    @Body()
    body: {
      scope: AttendanceScope;
      serviceDate: string;
      churchServiceId?: string;
      serviceUnitId?: string;
      familyId?: string;
      entries: Array<{ memberId: string; present: boolean; notes?: string }>;
    },
    @CurrentUser() user: AuthUser,
  ) {
    return this.membershipAttendance.recordBulk(churchId, body, user.userId);
  }

  @Get('attendance/summary/service')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  serviceAttendanceSummary(
    @ChurchId() churchId: string,
    @Query('churchServiceId') churchServiceId: string,
    @Query('serviceDate') serviceDate: string,
  ) {
    return this.membershipAttendance.serviceSummary(churchId, churchServiceId, serviceDate);
  }

  @Get('attendance/summary/family/:familyId')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  familyAttendanceSummary(
    @ChurchId() churchId: string,
    @Param('familyId') familyId: string,
    @Query('serviceDate') serviceDate: string,
  ) {
    return this.membershipAttendance.familySummary(churchId, familyId, serviceDate);
  }

  @Get('church-services')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  @ApiOperation({ summary: 'Fixed service catalog for this church (attendance)' })
  listChurchServices(@ChurchId() churchId: string) {
    return this.membershipConfig.listChurchServices(churchId);
  }

  @Post('church-services')
  @MemberAdmin()
  createChurchService(@ChurchId() churchId: string, @Body() body: Record<string, unknown>) {
    return this.membershipConfig.createChurchService(
      churchId,
      body as Parameters<MembershipConfigService['createChurchService']>[1],
    );
  }

  @Patch('church-services/:id')
  @MemberAdmin()
  updateChurchService(
    @ChurchId() churchId: string,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.membershipConfig.updateChurchService(
      churchId,
      id,
      body as Parameters<MembershipConfigService['updateChurchService']>[2],
    );
  }

  @Delete('church-services/:id')
  @Roles('ADMIN', 'PASTOR')
  deleteChurchService(@ChurchId() churchId: string, @Param('id') id: string) {
    return this.membershipConfig.deleteChurchService(churchId, id);
  }

  @Get('class-definitions')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  @ApiOperation({ summary: 'Configurable membership class levels (101–401, etc.)' })
  listClassDefinitions(@ChurchId() churchId: string) {
    return this.membershipConfig.listClassDefinitions(churchId);
  }

  @Post('class-definitions')
  @MemberAdmin()
  createClassDefinition(@ChurchId() churchId: string, @Body() body: Record<string, unknown>) {
    return this.membershipConfig.createClassDefinition(
      churchId,
      body as Parameters<MembershipConfigService['createClassDefinition']>[1],
    );
  }

  @Patch('class-definitions/:id')
  @MemberAdmin()
  updateClassDefinition(
    @ChurchId() churchId: string,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.membershipConfig.updateClassDefinition(
      churchId,
      id,
      body as Parameters<MembershipConfigService['updateClassDefinition']>[2],
    );
  }

  @Delete('class-definitions/:id')
  @Roles('ADMIN', 'PASTOR')
  deleteClassDefinition(@ChurchId() churchId: string, @Param('id') id: string) {
    return this.membershipConfig.deleteClassDefinition(churchId, id);
  }

  @Post('config/seed-defaults')
  @MemberAdmin()
  @ApiOperation({ summary: 'Seed default services + class levels for this church' })
  seedConfigDefaults(@ChurchId() churchId: string) {
    return this.membershipConfig.seedChurchDefaults(churchId);
  }

  @Get('weekly-attendance-flow')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  @ApiOperation({ summary: 'Weekly sanctuary headcounts from Ushering service unit' })
  getWeeklyAttendanceFlow(
    @ChurchId() churchId: string,
    @Query('weeks') weeks?: string,
  ) {
    const w = Math.min(12, Math.max(1, parseInt(weeks ?? '6', 10) || 6));
    return this.membershipService.getUsheringWeeklyAttendanceFlow(churchId, w);
  }

  @Get('celebrations')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  @ApiOperation({ summary: 'Upcoming birthdays and special anniversaries' })
  async getCelebrations(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('days') days?: string,
    @Query('birthdaysPage') birthdaysPage?: string,
    @Query('birthdaysLimit') birthdaysLimit?: string,
    @Query('anniversariesPage') anniversariesPage?: string,
    @Query('anniversariesLimit') anniversariesLimit?: string,
  ) {
    const windowDays = Math.min(90, Math.max(7, parseInt(days ?? '30', 10) || 30));
    const parsePage = (v?: string) => Math.max(1, parseInt(v ?? '1', 10) || 1);
    const parseLimit = (v?: string) => Math.min(50, Math.max(1, parseInt(v ?? '8', 10) || 8));
    const data = await this.membershipCelebrations.getCelebrations(churchId, windowDays, {
      birthdaysPage: parsePage(birthdaysPage),
      birthdaysLimit: parseLimit(birthdaysLimit),
      anniversariesPage: parsePage(anniversariesPage),
      anniversariesLimit: parseLimit(anniversariesLimit),
    });
    const viewer = await this.memberPrivacy.resolveViewerFromDb(user, churchId);
    if (viewer.isLeadership) return data;
    const birthdays = await this.memberPrivacy.projectMemberList(
      churchId,
      viewer,
      data.birthdays.items as unknown as Record<string, unknown>[],
    );
    const anniversaries = await this.memberPrivacy.projectMemberList(
      churchId,
      viewer,
      data.anniversaries.items as unknown as Record<string, unknown>[],
    );
    return {
      ...data,
      birthdays: { ...data.birthdays, items: birthdays },
      anniversaries: { ...data.anniversaries, items: anniversaries },
    };
  }

  @Get('family-map/preview')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Static SVG family map preview (no CARTO tiles)' })
  async getFamilyMapPreview(
    @ChurchId() churchId: string,
    @Res({ passthrough: false }) res: import('express').Response,
  ) {
    const { svg, revision } = await this.membershipFamilyMap.getFamilyMapPreviewSvg(churchId);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('ETag', `"${revision}"`);
    res.send(svg);
  }

  @Get('family-map/revision')
  @Roles('ADMIN', 'PASTOR')
  @ApiOperation({ summary: 'Revision hash for family map (no geocode)' })
  getFamilyMapRevision(@ChurchId() churchId: string) {
    return this.membershipFamilyMap.getFamilyMapRevision(churchId);
  }

  @Get('family-map')
  @Roles('ADMIN', 'PASTOR')
  @ApiOperation({ summary: 'Geocoded family locations (Church Admin / Pastor only)' })
  getFamilyMap(@ChurchId() churchId: string) {
    return this.membershipFamilyMap.getFamilyMapPins(churchId);
  }

  @Get('chop-attendance/defaults')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'CHOP submit defaults (today in church timezone, already recorded flag)' })
  getChopSubmitDefaults(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('meetingDate') meetingDate?: string,
    @Req() req?: Request,
  ) {
    return this.churchChopAttendance.getSubmitDefaults(churchId, user.userId, meetingDate, {
      route: 'GET /membership/chop-attendance/defaults',
      ip: req ? clientIpFromRequest(req) : null,
    });
  }

  @Get('chop-attendance/chart')
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @ApiOperation({ summary: 'CHOP attendance trend series for analytics (workforce + leadership)' })
  async chopAttendanceChart(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('weeks') weeks?: string,
    @Req() req?: Request,
  ) {
    await this.churchChopAttendance.assertCanViewAnalytics(user.userId, churchId, {
      route: 'GET /membership/chop-attendance/chart',
      ip: req ? clientIpFromRequest(req) : null,
    });
    const w = Math.min(52, Math.max(1, parseInt(weeks ?? '8', 10) || 8));
    return this.churchChopAttendance.chartSeries(churchId, w);
  }

  @Get('chop-attendance')
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Daily morning prayer (CHOP) attendance table — admin, pastor, workforce leaders',
  })
  async listChopAttendance(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Req() req?: Request,
  ) {
    await this.churchChopAttendance.assertCanViewAnalytics(user.userId, churchId, {
      route: 'GET /membership/chop-attendance',
      ip: req ? clientIpFromRequest(req) : null,
    });
    const limitNum = limit ? Math.min(366, Math.max(1, parseInt(limit, 10) || 120)) : 120;
    return this.churchChopAttendance.list(churchId, { from, to, limit: limitNum });
  }

  @Get('chop-attendance/pool/summary')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'CHOP pool inbox summary (pending count — admin / pastor)' })
  async chopPoolSummary(@ChurchId() churchId: string, @CurrentUser() user: AuthUser, @Req() req: Request) {
    const pendingCount = await this.churchChopPool.pendingCount(churchId, user.userId, {
      route: 'GET /membership/chop-attendance/pool/summary',
      ip: clientIpFromRequest(req),
    });
    return { pendingCount };
  }

  @Get('chop-attendance/pool')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @ApiOperation({ summary: 'CHOP proposal pool (admin / pastor inbox)' })
  listChopPool(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Req() req?: Request,
  ) {
    const limitNum = limit ? Math.min(200, Math.max(1, parseInt(limit, 10) || 50)) : 50;
    const allowed = ['PENDING', 'ACCEPTED', 'DECLINED'] as const;
    const statusFilter =
      status && allowed.includes(status as (typeof allowed)[number])
        ? (status as (typeof allowed)[number])
        : undefined;
    return this.churchChopPool.list(
      churchId,
      user.userId,
      { status: statusFilter, limit: limitNum },
      {
        route: 'GET /membership/chop-attendance/pool',
        ip: req ? clientIpFromRequest(req) : null,
      },
    );
  }

  @Post('chop-attendance/pool')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Submit CHOP attendance proposal to verification pool' })
  submitChopPool(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: CreateChurchChopPoolSubmissionDto,
    @Req() req: Request,
  ) {
    return this.churchChopPool.submit(churchId, user.userId, body, {
      route: 'POST /membership/chop-attendance/pool',
      ip: clientIpFromRequest(req),
    });
  }

  @Post('chop-attendance/pool/:id/accept')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Accept CHOP pool proposal → official register (last accept wins per date)' })
  acceptChopPool(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AcceptChurchChopPoolSubmissionDto,
    @Req() req: Request,
  ) {
    return this.churchChopPool.accept(churchId, user.userId, id, body, {
      route: 'POST /membership/chop-attendance/pool/:id/accept',
      ip: clientIpFromRequest(req),
    });
  }

  @Post('chop-attendance/pool/:id/decline')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Decline CHOP pool proposal' })
  declineChopPool(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: DeclineChurchChopPoolSubmissionDto,
    @Req() req: Request,
  ) {
    return this.churchChopPool.decline(churchId, user.userId, id, body, {
      route: 'POST /membership/chop-attendance/pool/:id/decline',
      ip: clientIpFromRequest(req),
    });
  }

  @Post('chop-attendance')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Record official CHOP attendance directly (admin / pastor backfill)' })
  createChopAttendance(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: CreateChurchChopAttendanceDto,
  ) {
    return this.churchChopAttendance.create(churchId, user.userId, body);
  }

  @Patch('chop-attendance/:id')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Correct CHOP attendance (admin / pastor only)' })
  updateChopAttendance(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateChurchChopAttendanceDto,
    @Req() req: Request,
  ) {
    return this.churchChopAttendance.update(churchId, user.userId, id, body, {
      route: 'PATCH /membership/chop-attendance/:id',
      ip: clientIpFromRequest(req),
    });
  }

  @Get('analytics')
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  @ApiOperation({
    summary:
      'Membership analytics dashboard (no giving) — filters: date range, compare, status, stages, unit, province/cell, service type, demographics',
  })
  getAnalytics(
    @ChurchId() churchId: string,
    @Query() query: Record<string, string | undefined>,
  ) {
    const parsed = parseMembershipAnalyticsQuery(query ?? {});
    return this.membershipAnalytics.getDashboard(churchId, parsed);
  }

  @Get('analytics/growth-trends')
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  @ApiOperation({ summary: 'Growth trend series (module 9)' })
  async getGrowthTrends(
    @ChurchId() churchId: string,
    @Query() query: Record<string, string | undefined>,
  ) {
    const parsed = parseMembershipAnalyticsQuery(query ?? {});
    const dashboard = await this.membershipAnalytics.getDashboard(churchId, parsed);
    return dashboard.growthTrends;
  }

  @Get('analytics/targets')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  @ApiOperation({ summary: 'Church analytics targets / benchmarks' })
  getAnalyticsTargets(@ChurchId() churchId: string) {
    return this.membershipAnalytics.getTargets(churchId);
  }

  @Patch('analytics/targets')
  @Roles('ADMIN', 'PASTOR')
  @ApiOperation({ summary: 'Update church analytics targets (Admin / Pastor)' })
  updateAnalyticsTargets(
    @ChurchId() churchId: string,
    @Body()
    body: {
      retentionRate?: number | null;
      attendanceRate?: number | null;
      outreachCompletionRate?: number | null;
      monthlyNewMembers?: number | null;
    },
  ) {
    return this.membershipAnalytics.updateTargets(churchId, body);
  }

  @Get('analytics/digest-settings')
  @Roles('ADMIN', 'PASTOR')
  @ApiOperation({ summary: 'Weekly analytics email digest settings' })
  getAnalyticsDigestSettings(@ChurchId() churchId: string) {
    return this.membershipAnalytics.getDigestSettings(churchId);
  }

  @Patch('analytics/digest-settings')
  @Roles('ADMIN', 'PASTOR')
  @ApiOperation({ summary: 'Update weekly analytics email digest (opt-in)' })
  updateAnalyticsDigestSettings(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      enabled?: boolean;
      recipientEmails?: string[];
      weekday?: number;
      hourUtc?: number;
    },
  ) {
    return this.membershipAnalytics.updateDigestSettings(churchId, body, user.userId);
  }

  @Get('analytics/export')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  @ApiOperation({ summary: 'Export filtered analytics as CSV' })
  async exportAnalytics(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: Record<string, string | undefined>,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const parsed = parseMembershipAnalyticsQuery(query ?? {});
    const csv = await this.membershipAnalytics.exportDashboardCsv(
      churchId,
      user.userId,
      parsed,
      clientIpFromRequest(req),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="membership-analytics-${new Date().toISOString().slice(0, 10)}.csv"`,
    );
    res.send(csv);
  }
}
