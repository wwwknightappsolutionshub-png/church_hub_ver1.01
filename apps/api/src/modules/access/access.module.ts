import { Global, Module } from '@nestjs/common';
import { ModuleAccessService } from './module-access.service';
import { ModuleGrantsController } from './module-grants.controller';
import { ModuleGrantsService } from './module-grants.service';
import { WorkforceReportingAssignmentsController } from './workforce-reporting-assignments.controller';
import { WorkforceReportingAssignmentsService } from './workforce-reporting-assignments.service';
import { SecurityAuditModule } from '../../common/security/security-audit.module';

@Global()
@Module({
  imports: [SecurityAuditModule],
  controllers: [ModuleGrantsController, WorkforceReportingAssignmentsController],
  providers: [ModuleAccessService, ModuleGrantsService, WorkforceReportingAssignmentsService],
  exports: [ModuleAccessService, ModuleGrantsService, WorkforceReportingAssignmentsService],
})
export class AccessModule {}
