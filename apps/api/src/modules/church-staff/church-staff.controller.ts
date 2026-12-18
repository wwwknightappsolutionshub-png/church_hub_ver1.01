import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ChurchStaffService } from './church-staff.service';
import {
  AssignWsfSecretaryDto,
  CreateChurchStaffDto,
  CreatePastoralOfficerDto,
  UpdateChurchStaffDto,
} from './dto/church-staff.dto';
import { ChurchId, CurrentUser, AuthUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/decorators';

@ApiTags('church-staff')
@ApiBearerAuth()
@Controller('church-staff')
@Roles('PASTOR', 'ADMIN')
export class ChurchStaffController {
  constructor(private readonly staff: ChurchStaffService) {}

  @Get()
  list(@ChurchId() churchId: string) {
    return this.staff.list(churchId);
  }

  @Post()
  @Roles('PASTOR', 'ADMIN', 'WSF_ADMIN')
  create(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: CreateChurchStaffDto,
  ) {
    return this.staff.create(churchId, user.userId, body);
  }

  @Post('wsf-secretary')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  assignWsfSecretary(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: AssignWsfSecretaryDto,
  ) {
    return this.staff.assignWsfSecretary(churchId, user.userId, body.userId);
  }

  @Post('pastoral-officers')
  @Roles('ADMIN')
  createPastoralOfficer(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: CreatePastoralOfficerDto,
  ) {
    return this.staff.createPastoralOfficer(churchId, user.userId, body);
  }

  @Get(':id')
  getOne(@ChurchId() churchId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.staff.findOne(churchId, id);
  }

  @Patch(':id')
  update(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateChurchStaffDto,
  ) {
    return this.staff.update(churchId, id, user.userId, body);
  }

  @Delete(':id')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  remove(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.staff.remove(churchId, id, user.userId);
  }
}
