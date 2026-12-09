import { Module } from '@nestjs/common';
import { AdminService } from './admin.service';
import { AdminController } from './admin.controller';
import { MembershipModule } from '../membership/membership.module';
import { ServiceUnitsModule } from '../service-units/service-units.module';

@Module({
  imports: [MembershipModule, ServiceUnitsModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
