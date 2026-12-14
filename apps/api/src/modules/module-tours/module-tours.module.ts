import { Module } from '@nestjs/common';
import { ModuleToursController } from './module-tours.controller';
import { ModuleToursService } from './module-tours.service';

@Module({
  controllers: [ModuleToursController],
  providers: [ModuleToursService],
  exports: [ModuleToursService],
})
export class ModuleToursModule {}