import { Module } from '@nestjs/common';
import { MinistryCellsController } from './ministry-cells.controller';
import { MinistryCellsService } from './ministry-cells.service';
import { MinistryCellsAccessService } from './ministry-cells-access.service';
import { MinistryCellsDigestScheduler } from './ministry-cells-digest.scheduler';
import { WsfConnectService } from './wsf-connect.service';
import { MembershipModule } from '../membership/membership.module';
import { MemberPrivacyModule } from '../member-privacy/member-privacy.module';
import { CommunicationsModule } from '../communications/communications.module';
import { UploadsModule } from '../uploads/uploads.module';
import { SecurityAuditModule } from '../../common/security/security-audit.module';

@Module({
  imports: [
    MembershipModule,
    MemberPrivacyModule,
    CommunicationsModule,
    UploadsModule,
    SecurityAuditModule,
  ],
  controllers: [MinistryCellsController],
  providers: [
    MinistryCellsService,
    MinistryCellsAccessService,
    MinistryCellsDigestScheduler,
    WsfConnectService,
  ],
  exports: [MinistryCellsService, MinistryCellsAccessService],
})
export class MinistryCellsModule {}
