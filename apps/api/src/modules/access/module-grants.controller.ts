import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthUser, ChurchId, CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/decorators';
import { resolveClientIp } from '../../common/security/client-ip';
import { UpsertModuleGrantDto } from './dto/upsert-module-grant.dto';
import { ModuleGrantsService } from './module-grants.service';

@ApiTags('access')
@ApiBearerAuth()
@Controller('access/module-grants')
export class ModuleGrantsController {
  constructor(private readonly grants: ModuleGrantsService) {}

  @Get('mine')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  mine(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.grants.decision(user.userId, churchId);
  }

  @Get()
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  list(@ChurchId() churchId: string) {
    return this.grants.list(churchId);
  }

  @Put()
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  upsert(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpsertModuleGrantDto,
    @Req() req: Request,
  ) {
    return this.grants.upsert(churchId, user.userId, dto, resolveClientIp(req));
  }

  @Delete(':id')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  remove(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    return this.grants.remove(churchId, user.userId, id, resolveClientIp(req));
  }
}
