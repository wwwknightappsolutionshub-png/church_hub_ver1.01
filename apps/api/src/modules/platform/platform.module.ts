import { Module, forwardRef } from '@nestjs/common';
import { CacheModule } from '../../common/cache/cache.module';
import { SecurityAuditModule } from '../../common/security/security-audit.module';
import { AccessModule } from '../access/access.module';
import { AuthModule } from '../auth/auth.module';
import { MembershipModule } from '../membership/membership.module';
import { UploadsModule } from '../uploads/uploads.module';
import { MarketingInboundModule } from '../marketing-inbound/marketing-inbound.module';
import { PlatformController } from './platform.controller';
import { PlatformMarketingController } from './platform-marketing.controller';
import { PlatformService } from './platform.service';
import { PlatformProvisioningService } from './platform-provisioning.service';
import { PlatformMarketingService } from './platform-marketing.service';
import { PlatformMarketingDripService } from './platform-marketing-drip.service';
import { PlatformMarketingDripSchedulerService } from './platform-marketing-drip-scheduler.service';
import { PlatformAnalyticsService } from './platform-analytics.service';
import { PlatformAnalyticsController } from './platform-analytics.controller';
import { PlatformMessagingService } from './platform-messaging.service';
import {
  PlatformMessagingController,
  TenantSupportController,
  UserNotificationsController,
  HelpMeController,
} from './platform-messaging.controller';
import { PlatformAccessService } from './platform-access.service';
import { PlatformPermissionGuard } from './platform-permission.guard';
import { PlatformTeamService } from './platform-team.service';
import { PlatformTeamController } from './platform-team.controller';
import { PlatformCmsService } from './platform-cms.service';
import { PlatformCmsController } from './platform-cms.controller';
import { PlatformPrivacyService } from './platform-privacy.service';
import {
  PlatformPrivacyController,
  PrivacySelfServiceController,
} from './platform-privacy.controller';
import { PlatformWhatsAppConfigModule } from './platform-whatsapp-config.module';
import { PlatformWhatsAppController } from './platform-whatsapp.controller';
import {
  PlatformSiteTrackingController,
  PublicSiteTrackingController,
} from './platform-site-tracking.controller';
import { PlatformSiteTrackingService } from './platform-site-tracking.service';
import { PlatformGuideController, PublicGuideController } from './platform-guide.controller';
import { PlatformGuideService } from './platform-guide.service';
import { PlatformDelegationController } from './platform-delegation.controller';

@Module({
  imports: [
    AccessModule,
    MembershipModule,
    UploadsModule,
    PlatformWhatsAppConfigModule,
    MarketingInboundModule,
    CacheModule,
    SecurityAuditModule,
    forwardRef(() => AuthModule),
  ],
  controllers: [
    PlatformController,
    PlatformDelegationController,
    PlatformMarketingController,
    PlatformAnalyticsController,
    PlatformMessagingController,
    TenantSupportController,
    UserNotificationsController,
    HelpMeController,
    PlatformTeamController,
    PlatformCmsController,
    PlatformPrivacyController,
    PrivacySelfServiceController,
    PlatformWhatsAppController,
    PlatformSiteTrackingController,
    PublicSiteTrackingController,
    PublicGuideController,
    PlatformGuideController,
  ],
  providers: [
    PlatformService,
    PlatformProvisioningService,
    PlatformMarketingService,
    PlatformMarketingDripService,
    PlatformMarketingDripSchedulerService,
    PlatformAnalyticsService,
    PlatformMessagingService,
    PlatformAccessService,
    PlatformPermissionGuard,
    PlatformTeamService,
    PlatformCmsService,
    PlatformPrivacyService,
    PlatformSiteTrackingService,
    PlatformGuideService,
  ],
  exports: [
    PlatformService,
    PlatformMarketingService,
    PlatformMarketingDripService,
    PlatformAnalyticsService,
    PlatformMessagingService,
    PlatformAccessService,
    PlatformPermissionGuard,
    PlatformCmsService,
    PlatformPrivacyService,
    PlatformWhatsAppConfigModule,
  ],
})
export class PlatformModule {}
