import { Module, forwardRef } from '@nestjs/common';
import { MinistryCellsController } from './ministry-cells.controller';
import { MinistryCellsService } from './ministry-cells.service';
import { MinistryCellsDigestScheduler } from './ministry-cells-digest.scheduler';
import { WsfConnectService } from './wsf-connect.service';
import { MembershipModule } from '../membership/membership.module';
import { MemberPrivacyModule } from '../member-privacy/member-privacy.module';
import { CommunicationsModule } from '../communications/communications.module';
import { UploadsModule } from '../uploads/uploads.module';
import { SecurityAuditModule } from '../../common/security/security-audit.module';
import { AuthModule } from '../auth/auth.module';
import { AutomationModule } from '../automation/automation.module';
import { GeoModule } from '../geo/geo.module';
import { MinistryCellsMapService } from './ministry-cells-map.service';
import { CacheModule } from '../../common/cache/cache.module';
import { AccessModule } from '../access/access.module';
import { MinistryCellsSuggestModule } from './ministry-cells-suggest.module';
import { FollowUpModule } from '../follow-up/follow-up.module';
import { CellMembershipLeadsService } from './cell-membership-leads.service';
import { CellOrgHierarchyService } from './cell-org-hierarchy.service';
import { CellOrgMigrationService } from './cell-org-migration.service';
import { CellOrgSetupWizardService } from './cell-org-setup-wizard.service';
import { CellOrgRollupsService } from './cell-org-rollups.service';
import { CellReportPackagesService } from './cell-report-packages.service';
import { CellReportPackageSlaService } from './cell-report-package-sla.service';
import { CellReportPackageSlaScheduler } from './cell-report-package-sla.scheduler';

@Module({
  imports: [
    GeoModule,
    CacheModule,
    AccessModule,
    MinistryCellsSuggestModule,
    forwardRef(() => MembershipModule),
    MemberPrivacyModule,
    forwardRef(() => CommunicationsModule),
    UploadsModule,
    SecurityAuditModule,
    AuthModule,
    forwardRef(() => AutomationModule),
    forwardRef(() => FollowUpModule),
  ],
  controllers: [MinistryCellsController],
  providers: [
    MinistryCellsService,
    MinistryCellsDigestScheduler,
    WsfConnectService,
    MinistryCellsMapService,
    CellMembershipLeadsService,
    CellOrgHierarchyService,
    CellOrgMigrationService,
    CellOrgSetupWizardService,
    CellOrgRollupsService,
    CellReportPackagesService,
    CellReportPackageSlaService,
    CellReportPackageSlaScheduler,
  ],
  exports: [
    MinistryCellsService,
    MinistryCellsMapService,
    MinistryCellsSuggestModule,
  ],
})
export class MinistryCellsModule {}
