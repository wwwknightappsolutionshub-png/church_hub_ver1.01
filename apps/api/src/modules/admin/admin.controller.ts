import { Controller, Get, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import { ChurchId } from '../auth/current-user.decorator';
import { Roles } from '../auth/decorators';
import { WorkforceOversightService } from '../service-units/workforce-oversight.service';

function workforceRange(from?: string, to?: string) {
  const end = to ? new Date(to.length === 10 ? `${to}T23:59:59.999Z` : to) : new Date();
  const start = from ? new Date(from.length === 10 ? `${from}T00:00:00.000Z` : from) : new Date(end.getTime() - 84 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) {
    const fallbackEnd = new Date();
    return { from: new Date(fallbackEnd.getTime() - 84 * 24 * 60 * 60 * 1000), to: fallbackEnd };
  }
  return { from: start, to: end };
}

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin')
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly workforceOversight: WorkforceOversightService,
  ) {}

  @Get('overview')
  @Roles('ADMIN', 'PASTOR')
  @ApiOperation({ summary: 'Church leadership overview charts' })
  getOverview(@ChurchId() churchId: string) {
    return this.adminService.getLeadershipOverview(churchId);
  }

  @Get('dashboard')
  @Roles('ADMIN', 'PASTOR')
  @ApiOperation({ summary: 'Admin analytics dashboard metrics' })
  getDashboard(@ChurchId() churchId: string) {
    return this.adminService.getDashboardMetrics(churchId);
  }

  @Get('hub')
  @Roles('ADMIN', 'PASTOR')
  @ApiOperation({ summary: 'Unified admin command center (cross-module KPIs)' })
  getUnifiedHub(@ChurchId() churchId: string) {
    return this.adminService.getUnifiedHub(churchId);
  }

  @Get('attendance-performance')
  @Roles('ADMIN', 'PASTOR', 'LEADER')
  @ApiOperation({ summary: 'Sanctuary attendance from ushering weekly headcounts' })
  getAttendancePerformance(@ChurchId() churchId: string) {
    return this.adminService.getAttendancePerformance(churchId);
  }

  @Get('workforce-analytics')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Church-wide service unit workforce analytics' })
  getWorkforceAnalytics(
    @ChurchId() churchId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('unitId') unitId?: string,
  ) {
    const dates = workforceRange(from, to);
    return this.workforceOversight.resolveReportingScope(churchId, { churchStaff: true, unitId }).then((scope) =>
      this.workforceOversight.analytics(churchId, dates.from, dates.to, unitId ? scope.unitIds : null),
    );
  }

  @Get('workforce-attendance')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Church-wide service unit Sunday attendance' })
  async getWorkforceAttendance(
    @ChurchId() churchId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('unitId') unitId?: string,
  ) {
    const dates = workforceRange(from, to);
    const scope = await this.workforceOversight.resolveReportingScope(churchId, { churchStaff: true, unitId });
    const scopedIds = unitId ? scope.unitIds : null;
    const rows = await this.workforceOversight.attendance(churchId, dates.from, dates.to, scopedIds);
    const insights = await this.workforceOversight.attendanceInsights(churchId, dates.from, dates.to, scopedIds);
    return { units: scope.units, rows, insights };
  }

  @Get('workforce-meeting-reports')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Church-wide unit meeting reports' })
  async getWorkforceMeetingReports(
    @ChurchId() churchId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('unitId') unitId?: string,
  ) {
    const dates = workforceRange(from, to);
    const scope = await this.workforceOversight.resolveReportingScope(churchId, { churchStaff: true, unitId });
    const scopedIds = unitId ? scope.unitIds : null;
    const rows = await this.workforceOversight.meetingReports(churchId, dates.from, dates.to, scopedIds);
    return { units: scope.units, rows };
  }
}
