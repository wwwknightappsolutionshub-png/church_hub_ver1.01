import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsInt } from 'class-validator';
import { Type } from 'class-transformer';
import { Throttle } from '@nestjs/throttler';
import { ChurchId, CurrentUser, type AuthUser } from '../auth/current-user.decorator';
import { ModuleToursService } from './module-tours.service';

class UpdateModuleTourProgressDto {
  @IsIn(['completed', 'dismissed'])
  status!: 'completed' | 'dismissed';

  @Type(() => Number)
  @IsInt()
  version!: number;
}

@ApiTags('module-tours')
@ApiBearerAuth()
@Controller('module-tours')
export class ModuleToursController {
  constructor(private readonly tours: ModuleToursService) {}

  @Get('catalog')
  catalog() {
    return this.tours.catalog();
  }

  @Get('progress')
  progress(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.tours.listProgress(user.userId, churchId);
  }

  @Put('progress/:tourId')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  updateProgress(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('tourId') tourId: string,
    @Body() body: UpdateModuleTourProgressDto,
  ) {
    return this.tours.upsertProgress(user.userId, churchId, tourId, body);
  }
}