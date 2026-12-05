import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module';
import { DiscipleshipController } from './discipleship.controller';
import { DiscipleshipService } from './discipleship.service';

@Module({
  imports: [AccessModule],
  controllers: [DiscipleshipController],
  providers: [DiscipleshipService],
  exports: [DiscipleshipService],
})
export class DiscipleshipModule {}
