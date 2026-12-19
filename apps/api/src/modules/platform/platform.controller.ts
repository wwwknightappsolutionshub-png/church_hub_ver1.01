import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PlatformService } from './platform.service';
import { Roles, RequirePlatformPermission } from '../auth/decorators';
import { AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { CreateChurchDto } from './dto/create-church.dto';
import { UpdateChurchDto } from './dto/update-church.dto';
import { ResetTenantUserPasswordDto } from './dto/reset-tenant-user-password.dto';
import { PurgeChurchDto } from './dto/purge-church.dto';
import { UpdateTenantUserEmailDto } from './dto/update-tenant-user-email.dto';
import { UpdateOperationalEmailSchedulesDto } from './dto/operational-email-schedule.dto';
import { PlatformProvisionTenantStaffDto } from './dto/platform-provision-tenant-staff.dto';

@ApiTags('platform')
@ApiBearerAuth()
@Controller('platform')
@Roles('PLATFORM_ADMIN')
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  @Get('module-catalog')
  @RequirePlatformPermission('platform.tenants:read')
  moduleCatalog() {
    return this.platform.getModuleCatalog();
  }

  @Get('churches')
  @RequirePlatformPermission('platform.tenants:read')
  listChurches() {
    return this.platform.listChurches();
  }

  @Get('operational-email-schedules')
  @RequirePlatformPermission('platform.tenants:read')
  @ApiOperation({ summary: 'Per-church schedules for automatic operational emails' })
  listOperationalEmailSchedules() {
    return this.platform.listOperationalEmailSchedules();
  }

  @Patch('churches/:id/operational-email-schedules')
  @RequirePlatformPermission('platform.tenants:write')
  @ApiOperation({ summary: 'Update one church operational email schedule' })
  updateOperationalEmailSchedules(
    @Param('id') id: string,
    @Body() body: UpdateOperationalEmailSchedulesDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.platform.updateOperationalEmailSchedules(id, body, actor.userId);
  }

  @Get('churches/:id')
  @RequirePlatformPermission('platform.tenants:read')
  getChurch(@Param('id') id: string) {
    return this.platform.getChurch(id);
  }

  @Post('churches')
  @RequirePlatformPermission('platform.tenants:write')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  createChurch(@Body() body: CreateChurchDto, @CurrentUser() actor: AuthUser) {
    return this.platform.createChurch(body, actor.userId);
  }

  @Patch('churches/:id')
  @RequirePlatformPermission('platform.tenants:write')
  updateChurch(@Param('id') id: string, @Body() body: UpdateChurchDto) {
    return this.platform.updateChurch(id, body);
  }

  @Delete('churches/:id')
  @RequirePlatformPermission('platform.tenants:delete')
  @ApiOperation({ summary: 'Deactivate tenant (or hard-delete if it has no users)' })
  deleteChurch(@Param('id') id: string) {
    return this.platform.deleteChurch(id);
  }

  @Post('churches/:id/purge')
  @RequirePlatformPermission('platform.tenants:purge')
  @ApiOperation({
    summary:
      'Permanently delete tenant, all DB rows (users/emails/members), and upload files. Irreversible.',
  })
  permanentlyDeleteChurch(
    @Param('id') id: string,
    @Body() body: PurgeChurchDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.platform.permanentlyDeleteChurch(id, body, {
      userId: actor.userId,
      email: actor.email,
    });
  }

  @Patch('churches/:churchId/users/:userId/email')
  @RequirePlatformPermission('platform.tenants.staff:write')
  @ApiOperation({ summary: 'Update a tenant staff user email (platform admin)' })
  updateTenantUserEmail(
    @Param('churchId') churchId: string,
    @Param('userId') userId: string,
    @Body() body: UpdateTenantUserEmailDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.platform.updateTenantUserEmail(churchId, userId, body, {
      userId: actor.userId,
      email: actor.email,
    });
  }

  @Post('churches/:churchId/staff')
  @RequirePlatformPermission('platform.tenants.staff:write')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Provision a church administrator or lead pastor for a tenant' })
  provisionTenantStaff(
    @Param('churchId', ParseUUIDPipe) churchId: string,
    @Body() body: PlatformProvisionTenantStaffDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.platform.provisionTenantStaff(churchId, body, {
      userId: actor.userId,
      email: actor.email,
    });
  }

  @Post('churches/:churchId/users/:userId/deactivate')
  @RequirePlatformPermission('platform.tenants.staff:write')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Deactivate a tenant pastor or church admin (revokes login)' })
  deactivateTenantStaff(
    @Param('churchId', ParseUUIDPipe) churchId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.platform.deactivateTenantStaffUser(churchId, userId, {
      userId: actor.userId,
      email: actor.email,
    });
  }

  @Post('churches/:churchId/users/:userId/reset-password')
  @RequirePlatformPermission('platform.tenants.staff:write')
  @ApiOperation({ summary: 'Set or regenerate a tenant user password (platform admin)' })
  resetTenantUserPassword(
    @Param('churchId') churchId: string,
    @Param('userId') userId: string,
    @Body() body: ResetTenantUserPasswordDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.platform.resetTenantUserPassword(churchId, userId, body, {
      userId: actor.userId,
      email: actor.email,
    });
  }
}
