import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthUser, ChurchId, CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/decorators';
import { resolveClientIp } from '../../common/security/client-ip';
import { ReplaceWorkforceReportingAssignmentsDto } from './dto/replace-workforce-reporting-assignments.dto';
import { WorkforceReportingAssignmentsService } from './workforce-reporting-assignments.service';

@ApiTags('access')
@ApiBearerAuth()
@Controller('access/workforce-reporting-assignments')
export class WorkforceReportingAssignmentsController {
  constructor(private readonly assignments: WorkforceReportingAssignmentsService) {}

  @Get()
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  list(@ChurchId() churchId: string) {
    return this.assignments.list(churchId);
  }

  @Get('leaders')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  leaders(@ChurchId() churchId: string) {
    return this.assignments.eligibleLeaders(churchId);
  }

  @Get('units')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  units(@ChurchId() churchId: string) {
    return this.assignments.assignableUnits(churchId);
  }

  @Put('leaders/:memberId')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  replace(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() body: ReplaceWorkforceReportingAssignmentsDto,
    @Req() req: Request,
  ) {
    return this.assignments.replace(churchId, user.userId, memberId, body.serviceUnitIds, resolveClientIp(req));
  }
}