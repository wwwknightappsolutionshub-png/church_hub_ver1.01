import { Module, forwardRef } from '@nestjs/common';
import { ServiceUnitsController } from './service-units.controller';
import { ServiceUnitsDepartmentController } from './service-units-department.controller';
import { ServiceUnitsService } from './service-units.service';
import { ServiceUnitsDepartmentService } from './service-units-department.service';
import { ServiceUnitsDepartmentScheduler } from './service-units-department.scheduler';
import { ServiceUnitsAttendanceScheduler } from './service-units-attendance.scheduler';
import { RealtimeModule } from '../realtime/realtime.module';
import { MembershipModule } from '../membership/membership.module';
import { CommunicationsModule } from '../communications/communications.module';
import { AccessModule } from '../access/access.module';
import { AuthModule } from '../auth/auth.module';
import { AutomationModule } from '../automation/automation.module';
import { FollowUpModule } from '../follow-up/follow-up.module';
import { WorkforceOversightController } from './workforce-oversight.controller';
import { WorkforceOversightService } from './workforce-oversight.service';
import { WorkforceConnectService } from './workforce-connect.service';
import { WorkforceAlertService } from './workforce-alert.service';

@Module({
  imports: [
    RealtimeModule,
    MembershipModule,
    CommunicationsModule,
    AccessModule,
    AuthModule,
    FollowUpModule,
    forwardRef(() => AutomationModule),
  ],
  controllers: [ServiceUnitsDepartmentController, ServiceUnitsController, WorkforceOversightController],
  providers: [
    ServiceUnitsService,
    ServiceUnitsDepartmentService,
    WorkforceOversightService,
    WorkforceConnectService,
    WorkforceAlertService,
    ServiceUnitsDepartmentScheduler,
    ServiceUnitsAttendanceScheduler,
  ],
  exports: [ServiceUnitsService, ServiceUnitsDepartmentService, WorkforceOversightService],
})
export class ServiceUnitsModule {}
