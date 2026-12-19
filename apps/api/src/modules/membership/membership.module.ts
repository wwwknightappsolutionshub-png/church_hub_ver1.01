import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FollowUpModule } from '../follow-up/follow-up.module';
import { MemberPrivacyModule } from '../member-privacy/member-privacy.module';
import { SecurityAuditModule } from '../../common/security/security-audit.module';
import { ChurchContactIdentityModule } from '../../common/identity/church-contact-identity.module';
import { MembershipService } from './membership.service';
import { MembershipController } from './membership.controller';
import { MembershipImportController } from './membership-import.controller';
import { MembershipImportService } from './membership-import.service';
import { MembershipAccessService } from './membership-access.service';
import { MembershipConfigService } from './membership-config.service';
import { MembershipActivityService } from './membership-activity.service';
import { MembershipClassesService } from './membership-classes.service';
import { MembershipAttendanceService } from './membership-attendance.service';
import { MembershipTimelineService } from './membership-timeline.service';
import { MembershipAnalyticsService } from './membership-analytics.service';
import { MembershipRegistryService } from './membership-registry.service';
import { MembershipRegistryController } from './membership-registry.controller';
import { MembershipCelebrationsService } from './membership-celebrations.service';
import { MembershipFamilyMapService } from './membership-family-map.service';
import { EmailAdapter } from '../notifications/adapters/email.adapter';
import { MembershipAnalyticsDigestService } from './membership-analytics-digest.service';
import { ChurchChopAttendanceService } from './church-chop-attendance.service';
import { ChurchChopPoolService } from './church-chop-pool.service';
import { ChurchChopPoolDigestScheduler } from './church-chop-pool-digest.scheduler';
import { ChopSubmitAccessService } from './chop-submit-access.service';
import { MinistryCellsSuggestModule } from '../ministry-cells/ministry-cells-suggest.module';
import { CacheModule } from '../../common/cache/cache.module';

@Module({
  imports: [
    CacheModule,
    forwardRef(() => AuthModule),
    forwardRef(() => MinistryCellsSuggestModule),
    forwardRef(() => FollowUpModule),
    MemberPrivacyModule,
    SecurityAuditModule,
    ChurchContactIdentityModule,
  ],
  controllers: [MembershipController, MembershipImportController, MembershipRegistryController],
  providers: [
    MembershipImportService,
    MembershipService,
    MembershipAccessService,
    MembershipConfigService,
    MembershipActivityService,
    MembershipClassesService,
    MembershipAttendanceService,
    MembershipTimelineService,
    MembershipAnalyticsService,
    MembershipRegistryService,
    MembershipCelebrationsService,
    MembershipFamilyMapService,
    EmailAdapter,
    MembershipAnalyticsDigestService,
    ChurchChopAttendanceService,
    ChurchChopPoolService,
    ChurchChopPoolDigestScheduler,
    ChopSubmitAccessService,
  ],
  exports: [
    MembershipImportService,
    MembershipService,
    MembershipAccessService,
    MembershipConfigService,
    MembershipActivityService,
    MembershipClassesService,
    MembershipAttendanceService,
    MembershipTimelineService,
    MembershipAnalyticsService,
    MembershipRegistryService,
    MembershipCelebrationsService,
    MembershipFamilyMapService,
    ChurchChopAttendanceService,
    ChurchChopPoolService,
  ],
})
export class MembershipModule {}
