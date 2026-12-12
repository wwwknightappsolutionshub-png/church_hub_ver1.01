import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  CHURCH_TENANT_MODULE_IDS,
  CHURCH_TENANT_MODULE_LABELS,
  DEPARTMENT_MODULE_CODES,
  DELEGABLE_DASHBOARD_MODULES,
  PLATFORM_MODULE_CATALOG,
  parseTenantModulesFromSettings,
} from '@church-hub/shared-types';
import { AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { Roles, RequirePlatformPermission } from '../auth/decorators';
import { resolveClientIp } from '../../common/security/client-ip';
import { parseDepartmentModuleSettings } from '../../common/department-module-settings';
import { ModuleGrantsService } from '../access/module-grants.service';
import { UpsertModuleGrantDto } from '../access/dto/upsert-module-grant.dto';
import { PlatformService } from './platform.service';
import { PrismaService } from '../../prisma/prisma.module';

@ApiTags('platform')
@ApiBearerAuth()
@Controller('platform')
@Roles('PLATFORM_ADMIN')
export class PlatformDelegationController {
  constructor(
    private readonly platform: PlatformService,
    private readonly grants: ModuleGrantsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('delegation/catalog')
  @RequirePlatformPermission('platform.tenants:read')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Tenant module ids, department codes, and per-user grant targets' })
  delegationCatalog() {
    return {
      tenantModules: CHURCH_TENANT_MODULE_IDS.map((id) => ({
        id,
        label: CHURCH_TENANT_MODULE_LABELS[id],
      })),
      delegableRoutes: DELEGABLE_DASHBOARD_MODULES,
      moduleTable: PLATFORM_MODULE_CATALOG,
      leaderRoles: [
        { key: 'UNIT_ADMIN', label: 'Unit leader (any unit admin)' },
        { key: 'ESTABLISHMENT', label: 'Establishment unit leader' },
        { key: 'WORKFORCE', label: 'Workforce / Elders unit leader' },
        { key: 'CELL_LEADER', label: 'Cell leader / deputy' },
        { key: 'PROVINCIAL_PASTOR', label: 'Provincial pastor' },
      ],
    };
  }

  @Get('delegation/summary')
  @RequirePlatformPermission('platform.tenants:read')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Per-tenant module enablement and access-rule counts' })
  async delegationSummary() {
    const churches = await this.prisma.church.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        isActive: true,
        settings: true,
        _count: { select: { members: true, users: true } },
      },
    });
    const grantCounts = await this.prisma.moduleAccessGrant.groupBy({
      by: ['churchId'],
      _count: { _all: true },
    });
    const grantByChurch = new Map(grantCounts.map((g) => [g.churchId, g._count._all]));
    return churches.map((c) => {
      const tenantModules = parseTenantModulesFromSettings(c.settings);
      const enabledCount = CHURCH_TENANT_MODULE_IDS.filter((id) => tenantModules[id] !== false).length;
      const dept = parseDepartmentModuleSettings(c.settings);
      const deptEnabled = DEPARTMENT_MODULE_CODES.filter(
        (code) => dept.enabledModules?.[code] !== false,
      ).length;
      return {
        id: c.id,
        name: c.name,
        slug: c.slug,
        isActive: c.isActive,
        memberCount: c._count.members,
        userCount: c._count.users,
        tenantModulesEnabled: enabledCount,
        tenantModulesTotal: CHURCH_TENANT_MODULE_IDS.length,
        departmentModulesEnabled: deptEnabled,
        accessRuleCount: grantByChurch.get(c.id) ?? 0,
        tenantModules,
        departmentModuleSettings: dept,
      };
    });
  }

  @Get('churches/:churchId/service-units')
  @RequirePlatformPermission('platform.tenants:read')
  async listServiceUnits(@Param('churchId', ParseUUIDPipe) churchId: string) {
    await this.platform.assertChurchExists(churchId);
    return this.prisma.serviceUnit.findMany({
      where: { churchId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
      take: 200,
    });
  }

  @Get('churches/:churchId/module-grants')
  @RequirePlatformPermission('platform.tenants:read')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async listGrants(@Param('churchId', ParseUUIDPipe) churchId: string) {
    await this.platform.assertChurchExists(churchId);
    return this.grants.list(churchId);
  }

  @Put('churches/:churchId/module-grants')
  @RequirePlatformPermission('platform.tenants:write')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async upsertGrant(
    @Param('churchId', ParseUUIDPipe) churchId: string,
    @CurrentUser() actor: AuthUser,
    @Body() dto: UpsertModuleGrantDto,
    @Req() req: Request,
  ) {
    await this.platform.assertChurchExists(churchId);
    return this.grants.upsert(churchId, actor.userId, dto, resolveClientIp(req));
  }

  @Delete('churches/:churchId/module-grants/:id')
  @RequirePlatformPermission('platform.tenants:write')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  removeGrant(
    @Param('churchId', ParseUUIDPipe) churchId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: Request,
  ) {
    return this.grants.remove(churchId, actor.userId, id, resolveClientIp(req));
  }
}