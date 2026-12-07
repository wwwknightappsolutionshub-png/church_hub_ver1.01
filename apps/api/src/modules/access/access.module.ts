import { Global, Module } from '@nestjs/common';
import { ModuleAccessService } from './module-access.service';
import { ModuleGrantsController } from './module-grants.controller';
import { ModuleGrantsService } from './module-grants.service';

@Global()
@Module({
  controllers: [ModuleGrantsController],
  providers: [ModuleAccessService, ModuleGrantsService],
  exports: [ModuleAccessService, ModuleGrantsService],
})
export class AccessModule {}
