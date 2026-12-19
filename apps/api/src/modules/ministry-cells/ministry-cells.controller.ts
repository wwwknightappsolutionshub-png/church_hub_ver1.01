import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  CellFormKind,
  CellIncidentSeverity,
  CellIncidentStatus,
  CellPrayerStatus,
} from '@prisma/client';
import {
  CreateCellBranchSchema,
  CreateCellProvinceSchema,
  MapBranchProvinceSchema,
  UpdateCellBranchSchema,
  UpdateCellProvinceSchema,
  type CreateCellBranchInput,
  type CreateCellProvinceInput,
  type MapBranchProvinceInput,
  type UpdateCellBranchInput,
  type UpdateCellProvinceInput,
} from '@church-hub/shared-types';
import { ZodBody } from '../../common/decorators/zod-body.decorator';
import { MinistryCellsService } from './ministry-cells.service';
import { MinistryCellsMapService } from './ministry-cells-map.service';
import { MinistryCellsSuggestService } from './ministry-cells-suggest.service';
import { CellBranchSuggestQuerySchema } from '@church-hub/shared-types';
import { WsfConnectService } from './wsf-connect.service';
import { CellMembershipLeadsService } from './cell-membership-leads.service';
import { CellOrgHierarchyService } from './cell-org-hierarchy.service';
import { CellOrgMigrationService } from './cell-org-migration.service';
import { CellOrgSetupWizardService } from './cell-org-setup-wizard.service';
import { CellOrgSetupWizardDraftSchema } from '@church-hub/shared-types';
import { CellOrgRollupsService } from './cell-org-rollups.service';
import { CellReportPackagesService } from './cell-report-packages.service';
import {
  ReportPackagePeriodStartSchema,
  ReturnCellReportPackageSchema,
} from '@church-hub/shared-types';
import {
  PatchCellOrgLadderSchema,
  PatchCellOrgUnitSchema,
  ReplaceOrgMinisterSchema,
} from '@church-hub/shared-types';
import {
  AssignCellMembershipLeadSchema,
  PatchCellMembershipLeadSchema,
} from '@church-hub/shared-types';
import { ChurchId, CurrentUser, AuthUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/decorators';
import { AssignCellDeputyDto } from './dto/cell-deputy.dto';
import { SubmitCellIncidentDto } from './dto/wsf-dashboard.dto';
import { AssignWsfContactDto, OpenWsfThreadDto, SendWsfInviteDto, SendWsfMessageDto } from './dto/wsf-connect.dto';
import {
  EmailAnalyticsReportSchema,
  type EmailAnalyticsReportInput,
} from './dto/email-analytics-report.dto';
import {
  RecordCellAttendanceSchema,
  UpdateCellAttendanceSchema,
  type RecordCellAttendanceInput,
  type UpdateCellAttendanceInput,
} from './dto/cell-attendance.dto';
import {
  UpsertCellRollCallSchema,
  type UpsertCellRollCallInput,
} from './dto/cell-roll-call.dto';
import {
  AssignCellMinisterSchema,
  PokeCellMemberSchema,
  ProvisionCellLeadershipLoginSchema,
  type AssignCellMinisterInput,
  type PokeCellMemberInput,
  type ProvisionCellLeadershipLoginInput,
} from './dto/assign-cell-minister.dto';
import {
  DeputyRemovalRequestSchema,
  type DeputyRemovalRequestInput,
} from './dto/deputy-removal-request.dto';

@ApiTags('ministry-cells')
@ApiBearerAuth()
@Controller('ministry-cells')
export class MinistryCellsController {
  constructor(
    private readonly service: MinistryCellsService,
    private readonly cellMap: MinistryCellsMapService,
    private readonly cellSuggest: MinistryCellsSuggestService,
    private readonly wsfConnect: WsfConnectService,
    private readonly cellLeads: CellMembershipLeadsService,
    private readonly cellOrg: CellOrgHierarchyService,
    private readonly cellOrgMigration: CellOrgMigrationService,
    private readonly cellOrgSetupWizard: CellOrgSetupWizardService,
    private readonly cellOrgRollups: CellOrgRollupsService,
    private readonly cellReportPackages: CellReportPackagesService,
  ) {}

  @Get('report-packages')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'List hierarchical report packages (org hierarchy on)' })
  listReportPackages(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.cellReportPackages.list(user, churchId);
  }

  @Get('report-packages/:packageId')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Report package detail (top-down read)' })
  getReportPackage(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('packageId', ParseUUIDPipe) packageId: string,
  ) {
    return this.cellReportPackages.getOne(user, churchId, packageId);
  }

  @Post('report-packages/zone-weekly/compose')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Compose zone weekly package from cell WEEKLY_REPORT rows' })
  composeZoneWeeklyPackage(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ) {
    const parsed = ReportPackagePeriodStartSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Invalid payload');
    }
    return this.cellReportPackages.composeZoneWeekly(user, churchId, parsed.data);
  }

  @Post('report-packages/district-quarterly/compose')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Compose district quarterly package from submitted zone weeklies' })
  composeDistrictQuarterlyPackage(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ) {
    const parsed = ReportPackagePeriodStartSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Invalid payload');
    }
    return this.cellReportPackages.composeDistrictQuarterly(user, churchId, parsed.data);
  }

  @Post('report-packages/province-quarterly/compose')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Compose provincial quarterly package from district quarterlies' })
  composeProvinceQuarterlyPackage(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ) {
    const parsed = ReportPackagePeriodStartSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Invalid payload');
    }
    return this.cellReportPackages.composeProvinceQuarterly(user, churchId, parsed.data);
  }

  @Post('report-packages/:packageId/submit')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Submit report package (assistant on-behalf audited)' })
  submitReportPackage(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('packageId', ParseUUIDPipe) packageId: string,
  ) {
    return this.cellReportPackages.submit(user, churchId, packageId);
  }

  @Post('report-packages/:packageId/return')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Return submitted package to author for revision' })
  returnReportPackage(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('packageId', ParseUUIDPipe) packageId: string,
    @Body() body: unknown,
  ) {
    const parsed = ReturnCellReportPackageSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Invalid payload');
    }
    return this.cellReportPackages.returnPackage(user, churchId, packageId, parsed.data);
  }

  @Post('report-packages/:packageId/email-digest')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({ summary: 'Email package digest to org unit leader' })
  emailReportPackageDigest(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('packageId', ParseUUIDPipe) packageId: string,
  ) {
    return this.cellReportPackages.sendEmailDigest(user, churchId, packageId);
  }

  @Get('org-rollups')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Org-level roster + attendance KPI rollups (when hierarchy enabled)' })
  getOrgRollups(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.cellOrgRollups.getRollups(user, churchId, query);
  }

  @Get('org-hierarchy')
  @ApiOperation({ summary: 'Org ladder + tree (when enabled)' })
  getOrgHierarchy(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.cellOrg.getTree(user, churchId);
  }

  @Patch('org-hierarchy/ladder')
  @Roles('ADMIN', 'PASTOR', 'WSF_ADMIN', 'WSF_LEAD_PASTOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Update org ladder labels and enabled levels' })
  patchOrgLadder(@ChurchId() churchId: string, @CurrentUser() user: AuthUser, @Body() body: unknown) {
    const parsed = PatchCellOrgLadderSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Invalid payload');
    }
    return this.cellOrg.patchLadder(user, churchId, parsed.data);
  }

  @Post('org-hierarchy/units')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Add child org unit under a parent (district or zone)' })
  createOrgUnit(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ) {
    return this.cellOrg.createChildUnit(user, churchId, body);
  }

  @Patch('org-hierarchy/units/:unitId')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Update org unit name, leader, assistants' })
  patchOrgUnit(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('unitId', ParseUUIDPipe) unitId: string,
    @Body() body: unknown,
  ) {
    const parsed = PatchCellOrgUnitSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Invalid payload');
    }
    return this.cellOrg.patchUnit(user, churchId, unitId, parsed.data);
  }

  @Post('org-hierarchy/units/:unitId/reparent')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Re-parent zone or district org unit' })
  reparentOrgUnit(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('unitId', ParseUUIDPipe) unitId: string,
    @Body() body: unknown,
  ) {
    return this.cellOrg.reparentUnit(user, churchId, unitId, body);
  }

  @Delete('org-hierarchy/units/:unitId')
  @Roles('ADMIN', 'PASTOR', 'WSF_ADMIN', 'WSF_LEAD_PASTOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Remove district/zone subtree (cells stay; zone mapping cleared)' })
  deleteOrgUnit(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('unitId', ParseUUIDPipe) unitId: string,
  ) {
    return this.cellOrg.deleteOrgUnit(user, churchId, unitId);
  }

  @Post('org-hierarchy/zones/:zoneUnitId/branches/:branchId')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Assign a cell branch to a zone (structure drag-and-drop)' })
  assignBranchToZone(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('zoneUnitId', ParseUUIDPipe) zoneUnitId: string,
    @Param('branchId', ParseUUIDPipe) branchId: string,
  ) {
    return this.cellOrg.assignBranchToZone(user, churchId, zoneUnitId, branchId);
  }

  @Get('org-hierarchy/setup-wizard')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'First-time org setup wizard context + draft' })
  getOrgSetupWizard(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.cellOrgSetupWizard.getContext(user, churchId);
  }

  @Put('org-hierarchy/setup-wizard')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Save org setup wizard draft (ladder + tree nodes)' })
  saveOrgSetupWizard(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ) {
    const parsed = CellOrgSetupWizardDraftSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Invalid wizard draft');
    }
    return this.cellOrgSetupWizard.saveDraft(user, churchId, parsed.data);
  }

  @Post('org-hierarchy/setup-wizard/publish')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Publish org setup wizard and enable hierarchy' })
  publishOrgSetupWizard(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.cellOrgSetupWizard.publish(user, churchId);
  }

  @Post('org-hierarchy/migration/propose')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Propose default zone/district migration from provinces' })
  proposeOrgMigration(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.cellOrgMigration.proposeDefault(user, churchId);
  }

  @Post('org-hierarchy/migration/:migrationId/approve')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Approve migration and enable org hierarchy' })
  approveOrgMigration(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('migrationId', ParseUUIDPipe) migrationId: string,
  ) {
    return this.cellOrgMigration.approve(user, churchId, migrationId);
  }

  @Post('org-hierarchy/migration/:migrationId/reject')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  rejectOrgMigration(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('migrationId', ParseUUIDPipe) migrationId: string,
  ) {
    return this.cellOrgMigration.reject(user, churchId, migrationId);
  }

  @Get('cell-membership-leads')
  @ApiOperation({ summary: 'Cell membership leads (postcode captures awaiting cell assign)' })
  listCellMembershipLeads(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.cellLeads.list(user, churchId);
  }

  @Patch('cell-membership-leads/:followUpId')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Update lead address/postcode/branch override' })
  patchCellMembershipLead(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('followUpId', ParseUUIDPipe) followUpId: string,
    @Body() body: unknown,
  ) {
    const parsed = PatchCellMembershipLeadSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Invalid payload');
    }
    return this.cellLeads.patch(user, churchId, followUpId, parsed.data);
  }

  @Post('cell-membership-leads/:followUpId/assign')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Assign lead to a cell branch (creates member + notifications)' })
  assignCellMembershipLead(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('followUpId', ParseUUIDPipe) followUpId: string,
    @Body() body: unknown,
  ) {
    const parsed = AssignCellMembershipLeadSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Invalid payload');
    }
    return this.cellLeads.assign(user, churchId, followUpId, parsed.data);
  }

  @Get('context')
  @ApiOperation({ summary: 'Current user Ministry/Cells role and permissions' })
  getContext(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.service.getContext(user, churchId);
  }

  @Get('cell-map/preview')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Static SVG pin preview (no CARTO tiles)' })
  async getCellMapPreview(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: false }) res: import('express').Response,
  ) {
    const { svg, revision } = await this.cellMap.getCellMapPreviewSvg(user, churchId);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('ETag', `"${revision}"`);
    res.send(svg);
  }

  @Get('cell-map/revision')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Revision hash for cell map pins (cheap; no geocode)' })
  getCellMapRevision(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.cellMap.getCellMapRevision(user, churchId);
  }

  @Get('cell-map')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Geocoded cell branches by UK postcode (scoped like branch list)' })
  getCellMap(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.cellMap.getCellMapPins(user, churchId);
  }

  @Get('suggest-branches')
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Suggest cell branches for a congregant/establishment UK postcode',
  })
  suggestBranches(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('postcode') postcode: string,
  ) {
    const parsed = CellBranchSuggestQuerySchema.safeParse({ postcode });
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Invalid postcode');
    }
    return this.cellSuggest.suggestForPostcode(user, churchId, parsed.data.postcode);
  }

  @Get('wsf/dashboard')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  wsfDashboard(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.service.getWsfDashboard(user, churchId);
  }

  @Get('wsf/member-search')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  wsfMemberSearch(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('q') q = '',
  ) {
    return this.service.searchWsfMembers(user, churchId, q.slice(0, 80));
  }

  @Post('wsf/teaching')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  uploadWsfTeaching(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.service.uploadCellTeaching(user, churchId, file);
  }

  @Get('wsf/connect/reply-access')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  wsfReplyAccess(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.wsfConnect.replyAccess(user, churchId);
  }

  @Get('wsf/connect/unread-count')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  wsfUnreadCount(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.wsfConnect.unreadCount(user, churchId);
  }

  @Get('wsf/connect/recipients')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  wsfRecipients(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.wsfConnect.recipients(user, churchId);
  }

  @Get('wsf/connect/threads')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  wsfThreads(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.wsfConnect.threads(user, churchId);
  }

  @Post('wsf/connect/threads')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  wsfOpenThread(@ChurchId() churchId: string, @CurrentUser() user: AuthUser, @Body() body: OpenWsfThreadDto) {
    return this.wsfConnect.openThread(user, churchId, body.recipientUserId);
  }

  @Get('wsf/connect/threads/:id/messages')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  wsfMessages(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.wsfConnect.messages(user, churchId, id);
  }

  @Post('wsf/connect/threads/:id/messages')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  wsfSend(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SendWsfMessageDto,
  ) {
    return this.wsfConnect.sendMessage(user, churchId, id, body.body);
  }

  @Get('wsf/calendar')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  wsfCalendar(@ChurchId() churchId: string, @CurrentUser() user: AuthUser, @Query('month') month = '') {
    return this.wsfConnect.calendar(user, churchId, month);
  }

  @Get('wsf/invite')
  wsfInvite(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.wsfConnect.invite(user, churchId);
  }

  @Post('wsf/invite')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  wsfSendInvite(@ChurchId() churchId: string, @CurrentUser() user: AuthUser, @Body() body: SendWsfInviteDto) {
    return this.wsfConnect.sendInvite(user, churchId, body);
  }

  @Post('branches/:id/connect-contacts')
  @Roles('ADMIN', 'PASTOR', 'WSF_ADMIN', 'WSF_LEAD_PASTOR')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  assignWsfContact(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AssignWsfContactDto,
  ) {
    return this.wsfConnect.assignContact(user, churchId, id, body.userId);
  }

  @Get('branches')
  listBranches(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.service.listBranches(user, churchId);
  }

  @Get('branches/unassigned')
  @Roles(
    'ADMIN',
    'PASTOR',
    'PROVINCIAL_LEADER',
    'WSF_PROVINCIAL_MINISTER',
    'WSF_DISTRICT_MINISTER',
    'WSF_ZONAL_MINISTER',
    'WSF_ADMIN',
    'WSF_LEAD_PASTOR',
  )
  listUnassignedBranches(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.service.listUnassignedBranches(user, churchId);
  }

  @Patch('branches/:id/assign-minister')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  assignBranchMinister(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @ZodBody(AssignCellMinisterSchema) body: AssignCellMinisterInput,
  ) {
    return this.service.assignBranchMinister(user, churchId, id, body);
  }

  @Get('ministers')
  @Roles(
    'ADMIN',
    'PASTOR',
    'PROVINCIAL_LEADER',
    'WSF_PROVINCIAL_MINISTER',
    'WSF_DISTRICT_MINISTER',
    'WSF_ZONAL_MINISTER',
    'WSF_ADMIN',
    'WSF_LEAD_PASTOR',
  )
  @ApiOperation({
    summary: 'Cell ministers roster (assigned leaders only — no member PII)',
  })
  listCellMinisters(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.service.listCellMinisters(user, churchId);
  }

  @Get('ministers/org/:level')
  @Roles(
    'ADMIN',
    'PASTOR',
    'PROVINCIAL_LEADER',
    'WSF_PROVINCIAL_MINISTER',
    'WSF_DISTRICT_MINISTER',
    'WSF_ZONAL_MINISTER',
    'WSF_ADMIN',
    'WSF_LEAD_PASTOR',
  )
  @ApiOperation({ summary: 'Org-unit ministers roster (province, district, or zone)' })
  listOrgMinisters(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('level') level: string,
  ) {
    if (level !== 'province' && level !== 'district' && level !== 'zone') {
      throw new BadRequestException('level must be province, district, or zone');
    }
    return this.service.listOrgMinisters(user, churchId, level);
  }

  @Post('ministers/org/:level/:id/replace')
  @Roles('ADMIN', 'PASTOR', 'WSF_ADMIN', 'WSF_LEAD_PASTOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Remove an org minister and assign a replacement on the same unit',
  })
  replaceOrgMinister(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('level') level: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    if (level !== 'province' && level !== 'district' && level !== 'zone') {
      throw new BadRequestException('level must be province, district, or zone');
    }
    const parsed = ReplaceOrgMinisterSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Invalid payload');
    }
    return this.service.replaceOrgMinister(
      user,
      churchId,
      level,
      id,
      parsed.data.replacementUserId,
    );
  }

  @Post('branches')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  createBranch(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @ZodBody(CreateCellBranchSchema) body: CreateCellBranchInput,
  ) {
    return this.service.createBranch(user, churchId, body);
  }

  @Get('branches/:id')
  getBranch(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.getBranchDetail(user, churchId, id);
  }

  @Patch('branches/:id')
  @Roles('ADMIN', 'PASTOR')
  updateBranch(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @ZodBody(UpdateCellBranchSchema) body: UpdateCellBranchInput,
  ) {
    return this.service.updateBranch(user, churchId, id, body);
  }

  @Post('branches/:id/map-province')
  @Roles('ADMIN', 'PASTOR')
  mapBranchProvince(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @ZodBody(MapBranchProvinceSchema) body: MapBranchProvinceInput,
  ) {
    return this.service.mapBranchToProvince(user, churchId, id, body.provinceId);
  }

  @Get('provinces')
  listProvinces(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.service.listProvinces(user, churchId);
  }

  @Post('digests/weekly')
  @Roles('ADMIN', 'PASTOR')
  @ApiOperation({
    summary:
      'Send full cell/ministry digest (all provinces, one table) to one Admin + one Pastor',
  })
  sendFullDigest(
    @ChurchId() churchId: string,
    @Body() body?: { asOf?: string },
  ) {
    return this.service.sendFullCellDigest(churchId, body?.asOf);
  }

  @Post('provinces')
  @Roles('ADMIN', 'PASTOR')
  createProvince(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @ZodBody(CreateCellProvinceSchema) body: CreateCellProvinceInput,
  ) {
    return this.service.createProvince(user, churchId, body);
  }

  @Patch('provinces/:id')
  @Roles('ADMIN', 'PASTOR')
  updateProvince(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @ZodBody(UpdateCellProvinceSchema) body: UpdateCellProvinceInput,
  ) {
    return this.service.updateProvince(user, churchId, id, body);
  }

  @Delete('provinces/:id')
  @Roles('ADMIN', 'PASTOR', 'WSF_ADMIN', 'WSF_LEAD_PASTOR')
  deleteProvince(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.deleteProvince(user, churchId, id);
  }

  @Get('provincial-leader-candidates')
  @Roles('ADMIN', 'PASTOR', 'WSF_ADMIN')
  provincialLeaderCandidates(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('excludeProvinceId') excludeProvinceId?: string,
    @Query('includeUserId', new ParseUUIDPipe({ optional: true })) includeUserId?: string,
  ) {
    return this.service.listProvincialLeaderCandidates(
      user,
      churchId,
      excludeProvinceId,
      includeUserId,
    );
  }

  @Get('district-minister-candidates')
  @Roles('ADMIN', 'PASTOR', 'WSF_ADMIN', 'WSF_LEAD_PASTOR')
  districtMinisterCandidates(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('excludeOrgUnitId', new ParseUUIDPipe({ optional: true })) excludeOrgUnitId?: string,
    @Query('includeUserId', new ParseUUIDPipe({ optional: true })) includeUserId?: string,
  ) {
    return this.service.listDistrictMinisterCandidates(
      user,
      churchId,
      excludeOrgUnitId,
      includeUserId,
    );
  }

  @Get('zonal-minister-candidates')
  @Roles('ADMIN', 'PASTOR', 'WSF_ADMIN', 'WSF_LEAD_PASTOR')
  zonalMinisterCandidates(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('excludeOrgUnitId', new ParseUUIDPipe({ optional: true })) excludeOrgUnitId?: string,
    @Query('includeUserId', new ParseUUIDPipe({ optional: true })) includeUserId?: string,
  ) {
    return this.service.listZonalMinisterCandidates(
      user,
      churchId,
      excludeOrgUnitId,
      includeUserId,
    );
  }

  @Get('provinces/:id/attendance-report')
  provinceAttendanceReport(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.getProvinceAttendanceReport(user, churchId, id, {
      from,
      to,
    });
  }

  @Delete('branches/:id')
  @Roles('ADMIN', 'PASTOR')
  deleteBranch(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.deleteBranch(user, churchId, id);
  }

  @Get('branches/:id/deputies')
  @ApiOperation({ summary: 'List Assistant/Secretary deputies for a cell branch' })
  listBranchDeputies(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.listBranchDeputies(user, churchId, id);
  }

  @Get('branches/:id/deputy-candidates')
  @ApiOperation({
    summary: 'List users eligible to be Assistant/Secretary on this branch (assigners only)',
  })
  listBranchDeputyCandidates(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.listDeputyCandidates(user, churchId, { branchId: id });
  }

  @Post('branches/:id/deputies')
  @ApiOperation({
    summary: 'Assign Assistant or Secretary (primary cell leader or church staff)',
  })
  assignBranchDeputy(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AssignCellDeputyDto,
  ) {
    return this.service.assignBranchDeputy(user, churchId, id, body);
  }

  @Post('branches/:id/deputies/:deputyId/removal-request')
  @ApiOperation({
    summary: 'Primary cell minister requests admin/pastor remove a branch deputy',
  })
  requestBranchDeputyRemoval(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('deputyId') deputyId: string,
    @ZodBody(DeputyRemovalRequestSchema) body: DeputyRemovalRequestInput,
  ) {
    return this.service.requestBranchDeputyRemoval(user, churchId, id, deputyId, body);
  }

  @Delete('branches/:id/deputies/:deputyId')
  @ApiOperation({ summary: 'Remove a cell branch Assistant or Secretary' })
  removeBranchDeputy(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('deputyId') deputyId: string,
  ) {
    return this.service.removeBranchDeputy(user, churchId, id, deputyId);
  }

  @Get('provinces/:id/deputies')
  @ApiOperation({ summary: 'List Assistant/Secretary deputies for a province' })
  listProvinceDeputies(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.listProvinceDeputies(user, churchId, id);
  }

  @Get('provinces/:id/deputy-candidates')
  @ApiOperation({
    summary: 'List users eligible to be Assistant/Secretary on this province (assigners only)',
  })
  listProvinceDeputyCandidates(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.listDeputyCandidates(user, churchId, { provinceId: id });
  }

  @Post('provinces/:id/deputies')
  @ApiOperation({
    summary: 'Assign province Assistant or Secretary (primary provincial leader or church staff)',
  })
  assignProvinceDeputy(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AssignCellDeputyDto,
  ) {
    return this.service.assignProvinceDeputy(user, churchId, id, body);
  }

  @Delete('provinces/:id/deputies/:deputyId')
  @ApiOperation({ summary: 'Remove a province Assistant or Secretary' })
  removeProvinceDeputy(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('deputyId') deputyId: string,
  ) {
    return this.service.removeProvinceDeputy(user, churchId, id, deputyId);
  }

  @Post('branches/:id/members')
  addMember(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { memberId: string },
  ) {
    return this.service.addMember(user, churchId, id, body.memberId);
  }

  @Post('branches/:id/members/create')
  createMemberAndAdd(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.service.createMemberAndAdd(user, churchId, id, body);
  }

  @Get('registry-catalog')
  registryCatalog(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.service.getRegistryCatalog(user, churchId);
  }

  @Delete('branches/:branchId/members/:memberId')
  removeMember(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('branchId') branchId: string,
    @Param('memberId') memberId: string,
  ) {
    return this.service.removeMember(user, churchId, branchId, memberId);
  }

  @Get('forms')
  listForms(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.service.listForms(user, churchId);
  }

  @Post('forms')
  @Roles('ADMIN', 'PASTOR')
  upsertForm(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      id?: string;
      kind: CellFormKind;
      name: string;
      description?: string;
      fields?: unknown;
      isActive?: boolean;
    },
  ) {
    return this.service.upsertForm(user, churchId, body);
  }

  @Post('forms/seed-defaults')
  @Roles('ADMIN', 'PASTOR')
  seedForms(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.service.seedDefaultForms(user, churchId);
  }

  @Get('teaching')
  listTeaching(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.service.listTeaching(user, churchId);
  }

  @Post('teaching')
  @Roles('ADMIN', 'PASTOR')
  upsertTeaching(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      id?: string;
      title: string;
      description?: string;
      fileUrl?: string;
      content?: string;
      sortOrder?: number;
    },
  ) {
    return this.service.upsertTeaching(user, churchId, body);
  }

  @Delete('teaching/:id')
  @Roles('ADMIN', 'PASTOR')
  deleteTeaching(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.deleteTeaching(user, churchId, id);
  }

  @Post('branches/:id/reports')
  submitReport(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { formId: string; payload: Record<string, unknown> },
  ) {
    return this.service.submitReport(user, churchId, id, body);
  }

  @Get('branches/:id/reports')
  listReports(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.listReports(user, churchId, id);
  }

  @Post('branches/:id/attendance')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  recordAttendance(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @ZodBody(RecordCellAttendanceSchema) body: RecordCellAttendanceInput,
  ) {
    return this.service.recordAttendance(user, churchId, id, body);
  }

  @Get('branches/:id/attendance')
  listAttendance(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.listAttendance(user, churchId, id);
  }

  @Patch('branches/:id/attendance/:attendanceId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  updateAttendance(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('attendanceId') attendanceId: string,
    @ZodBody(UpdateCellAttendanceSchema) body: UpdateCellAttendanceInput,
  ) {
    return this.service.updateAttendance(user, churchId, id, attendanceId, body);
  }

  @Get('branches/:id/roll-call/sessions')
  listRollCallSessions(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.listRollCallSessions(user, churchId, id, from, to);
  }

  @Get('branches/:id/roll-call/sessions/:sessionId')
  getRollCallSession(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('sessionId') sessionId: string,
  ) {
    return this.service.getRollCallSession(user, churchId, id, sessionId);
  }

  @Put('branches/:id/roll-call/sessions')
  upsertRollCallSession(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @ZodBody(UpsertCellRollCallSchema) body: UpsertCellRollCallInput,
  ) {
    return this.service.upsertRollCallSession(user, churchId, id, body);
  }

  @Get('branches/:id/reminders')
  listBranchReminders(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.listBranchReminders(user, churchId, id);
  }

  @Post('branches/:id/reminders/poke')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  pokeCellMember(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @ZodBody(PokeCellMemberSchema) body: PokeCellMemberInput,
  ) {
    return this.service.pokeCellMember(user, churchId, id, body);
  }

  @Get('branches/:id/roll-call/member-stats')
  rollCallMemberStats(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('sessions') sessions?: string,
  ) {
    const limit = sessions ? Number.parseInt(sessions, 10) : 12;
    return this.service.rollCallMemberStats(user, churchId, id, Number.isFinite(limit) ? limit : 12);
  }

  @Get('branches/:id/analytics')
  branchAnalytics(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.getBranchAnalytics(user, churchId, id);
  }

  @Post('branches/:id/incidents')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  submitIncident(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: SubmitCellIncidentDto,
  ) {
    return this.service.submitIncident(user, churchId, id, body);
  }

  @Get('branches/:id/incidents')
  listIncidents(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.listIncidents(user, churchId, id);
  }

  @Patch('incidents/:id')
  updateIncident(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status?: CellIncidentStatus; severity?: CellIncidentSeverity },
  ) {
    return this.service.updateIncident(user, churchId, id, body);
  }

  @Get('branches/:id/prayers')
  listPrayers(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.listPrayers(user, churchId, id);
  }

  @Post('branches/:id/prayers')
  createPrayer(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body()
    body: { title: string; body?: string; memberId?: string; isAnonymous?: boolean },
  ) {
    return this.service.createPrayer(user, churchId, id, body);
  }

  @Patch('prayers/:id')
  updatePrayer(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status?: CellPrayerStatus },
  ) {
    return this.service.updatePrayer(user, churchId, id, body);
  }

  @Get('branches/:id/messages')
  listMessages(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.listMessages(user, churchId, id);
  }

  @Post('branches/:id/messages')
  sendMessage(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { toUserId: string; body: string },
  ) {
    return this.service.sendMessage(user, churchId, id, body);
  }

  @Patch('messages/:id/read')
  markRead(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.markMessageRead(user, churchId, id);
  }

  @Get('branches/:id/contacts')
  listContacts(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.listLeadershipContacts(user, churchId, id);
  }

  @Get('reminders')
  listReminders(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('branchId') branchId?: string,
  ) {
    return this.service.listReminders(user, churchId, branchId);
  }

  @Post('reminders')
  @Roles('ADMIN', 'PASTOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  createReminder(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      branchId?: string;
      userId?: string;
      title: string;
      body?: string;
      remindAt: string;
    },
  ) {
    return this.service.createReminder(user, churchId, body);
  }

  @Post('leadership/provision-member-login')
  @Roles('ADMIN', 'PASTOR', 'WSF_ADMIN')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  provisionCellLeadershipMemberLogin(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @ZodBody(ProvisionCellLeadershipLoginSchema) body: ProvisionCellLeadershipLoginInput,
  ) {
    return this.service.provisionCellLeadershipMemberLogin(user, churchId, body.memberId);
  }

  @Get('cell-minister-candidates')
  @Roles('ADMIN', 'PASTOR', 'WSF_ADMIN', 'WSF_LEAD_PASTOR')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Search congregants eligible as cell minister (excludes assigned ministers, assistants, secretaries)',
  })
  listCellMinisterCandidates(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('search') search?: string,
    @Query('excludeBranchId', new ParseUUIDPipe({ optional: true })) excludeBranchId?: string,
    @Query('includeUserId', new ParseUUIDPipe({ optional: true })) includeUserId?: string,
  ) {
    return this.service.listCellMinisterCandidates(user, churchId, {
      search,
      excludeBranchId,
      includeUserId,
    });
  }

  @Get('leader-candidates')
  @Roles('ADMIN', 'PASTOR')
  listLeaderCandidates(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.service.listLeaderCandidates(user, churchId);
  }

  @Get('available-members')
  listAvailableMembers(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('branchId') branchId?: string,
    @Query('search') search?: string,
  ) {
    return this.service.listAvailableMembers(user, churchId, branchId, search);
  }

  @Get('analytics')
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @Roles(
    'ADMIN',
    'PASTOR',
    'PROVINCIAL_LEADER',
    'WSF_PROVINCIAL_MINISTER',
    'WSF_DISTRICT_MINISTER',
    'WSF_ZONAL_MINISTER',
    'WSF_ADMIN',
    'WSF_LEAD_PASTOR',
  )
  analytics(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Query('branchId') branchId?: string,
    @Query('leaderUserId') leaderUserId?: string,
    @Query('location') location?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('groupBy') groupBy?: string,
    @Query('granularity') granularity?: string,
  ) {
    const normalizedGroupBy =
      groupBy === 'zone' || groupBy === 'district' || groupBy === 'branch' ? groupBy : undefined;
    const normalizedGranularity =
      granularity === 'month' || granularity === 'week' ? granularity : undefined;
    return this.service.getAnalytics(user, churchId, {
      branchId,
      leaderUserId,
      location,
      from,
      to,
      groupBy: normalizedGroupBy,
      granularity: normalizedGranularity,
    });
  }

  @Post('analytics/email-report')
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Roles(
    'ADMIN',
    'PASTOR',
    'PROVINCIAL_LEADER',
    'WSF_PROVINCIAL_MINISTER',
    'WSF_DISTRICT_MINISTER',
    'WSF_ZONAL_MINISTER',
    'WSF_ADMIN',
    'WSF_LEAD_PASTOR',
  )
  @ApiOperation({
    summary:
      'Email a filtered Ministry/Cells analytics report to Admin/Pastor (and the requester)',
  })
  emailAnalyticsReport(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @ZodBody(EmailAnalyticsReportSchema) body: EmailAnalyticsReportInput,
  ) {
    return this.service.emailAnalyticsReport(user, churchId, {
      from: body.from,
      to: body.to,
      branchId: body.branchId,
      location: body.location,
    });
  }
}
