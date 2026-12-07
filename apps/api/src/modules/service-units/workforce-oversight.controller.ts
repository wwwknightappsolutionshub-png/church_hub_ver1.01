import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ChurchId, CurrentUser, AuthUser } from '../auth/current-user.decorator';
import { WorkforceOversightService } from './workforce-oversight.service';
import { WorkforceConnectService } from './workforce-connect.service';
import { CreateWorkforceMeetingDto, OpenWorkforceThreadDto, SendWorkforceMessageDto } from './dto/workforce-phase3.dto';

function range(from?: string, to?: string) {
  const end = to ? new Date(to.length === 10 ? `${to}T23:59:59.999Z` : to) : new Date();
  const start = from ? new Date(from.length === 10 ? `${from}T00:00:00.000Z` : from) : new Date(end.getTime() - 84 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) {
    const fallbackEnd = new Date();
    return { from: new Date(fallbackEnd.getTime() - 84 * 24 * 60 * 60 * 1000), to: fallbackEnd };
  }
  return { from: start, to: end };
}

@ApiTags('workforce')
@ApiBearerAuth()
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Controller('workforce')
export class WorkforceOversightController {
  constructor(
    private readonly oversight: WorkforceOversightService,
    private readonly connect: WorkforceConnectService,
  ) {}

  @Get('attendance')
  async attendance(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('unitId') unitId?: string,
  ) {
    const ctx = await this.oversight.assertLeader(user.userId, churchId);
    const dates = range(from, to);
    const scope = await this.oversight.resolveReportingScope(churchId, { memberId: ctx.memberId, unitId });
    const rows = await this.oversight.attendance(churchId, dates.from, dates.to, scope.unitIds);
    const insights = await this.oversight.attendanceInsights(churchId, dates.from, dates.to, scope.unitIds);
    return { units: scope.units, rows, insights };
  }

  @Get('meeting-reports')
  async meetingReports(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('unitId') unitId?: string,
  ) {
    const ctx = await this.oversight.assertLeader(user.userId, churchId);
    const dates = range(from, to);
    const scope = await this.oversight.resolveReportingScope(churchId, { memberId: ctx.memberId, unitId });
    const rows = await this.oversight.meetingReports(churchId, dates.from, dates.to, scope.unitIds);
    return { units: scope.units, rows };
  }

  @Get('overview')
  async overview(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    const ctx = await this.oversight.assertLeader(user.userId, churchId);
    return this.oversight.overview(churchId, ctx.memberId ?? undefined);
  }

  @Get('reporting-scope')
  async reportingScope(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    const ctx = await this.oversight.assertLeader(user.userId, churchId);
    return this.oversight.reportingScopeForLeader(churchId, ctx.memberId);
  }

  @Get('analytics')
  async analytics(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('unitId') unitId?: string,
  ) {
    const ctx = await this.oversight.assertLeader(user.userId, churchId);
    const dates = range(from, to);
    const scope = await this.oversight.resolveReportingScope(churchId, { memberId: ctx.memberId, unitId });
    return this.oversight.analytics(churchId, dates.from, dates.to, scope.unitIds);
  }

  @Get('message-templates')
  async messageTemplates(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    await this.oversight.assertLeader(user.userId, churchId);
    return this.oversight.messageTemplates(churchId);
  }

  @Get('calendar')
  calendar(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('month') month?: string,
  ) {
    const now = new Date();
    const fallback = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    return this.connect.calendar(user.userId, churchId, month || fallback);
  }

  @Post('meetings')
  createMeeting(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: CreateWorkforceMeetingDto,
  ) {
    return this.connect.createMeeting(user.userId, churchId, body);
  }

  @Get('message-recipients')
  recipients(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.connect.recipients(user.userId, churchId);
  }

  @Get('unread-count')
  unreadCount(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.connect.unreadCount(user.userId, churchId);
  }

  @Get('threads')
  threads(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.connect.threads(user.userId, churchId);
  }

  @Post('threads')
  openThread(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: OpenWorkforceThreadDto,
  ) {
    return this.connect.openThread(user.userId, churchId, body.recipientUserId);
  }

  @Get('threads/:id/messages')
  threadMessages(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.connect.messages(user.userId, churchId, id);
  }

  @Post('threads/:id/messages')
  sendMessage(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SendWorkforceMessageDto,
  ) {
    return this.connect.sendMessage(user.userId, churchId, id, body.body);
  }

  @Get('notifications')
  notifications(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.connect.notifications(user.userId, churchId);
  }

  @Post('notifications/:id/read')
  markRead(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.connect.markNotificationRead(user.userId, churchId, id);
  }
}
