import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ChurchId, CurrentUser, type AuthUser } from '../auth/current-user.decorator';
import { DiscipleshipService, DISCIPLESHIP_CODES, type DiscipleshipCode } from './discipleship.service';
import {
  DiscipleshipEnrollmentDto,
  DiscipleshipMemberDto,
  DiscipleshipUserDto,
  ImportDiscipleshipLessonsDto,
  SaveDiscipleshipLessonsDto,
} from './dto/discipleship.dto';

function codeOf(value: string): DiscipleshipCode {
  const code = value.toUpperCase().replace(/-/g, '_') as DiscipleshipCode;
  if (!DISCIPLESHIP_CODES.includes(code)) throw new BadRequestException('Unknown class');
  return code;
}

@Controller('discipleship')
export class DiscipleshipController {
  constructor(private readonly discipleship: DiscipleshipService) {}

  @Get('access')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  access(@ChurchId() churchId: string, @CurrentUser() user: AuthUser) {
    return this.discipleship.access(churchId, user.userId);
  }

  @Get('member-search')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  searchMembers(@ChurchId() churchId: string, @CurrentUser() user: AuthUser, @Query('q') q = '') {
    return this.discipleship.searchMembers(churchId, user.userId, q);
  }

  @Get('user-search')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  searchUsers(@ChurchId() churchId: string, @CurrentUser() user: AuthUser, @Query('q') q = '') {
    return this.discipleship.searchUsers(churchId, user.userId, q);
  }

  @Get('classes/:code')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  getClass(@ChurchId() churchId: string, @CurrentUser() user: AuthUser, @Param('code') code: string) {
    return this.discipleship.getClass(churchId, user.userId, codeOf(code));
  }

  @Post('classes/:code/open')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  open(@ChurchId() churchId: string, @CurrentUser() user: AuthUser, @Param('code') code: string) {
    return this.discipleship.openClass(churchId, user.userId, codeOf(code));
  }

  @Post('classes/:code/complete')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  complete(@ChurchId() churchId: string, @CurrentUser() user: AuthUser, @Param('code') code: string) {
    return this.discipleship.completeClass(churchId, user.userId, codeOf(code));
  }

  @Post('classes/:code/enroll')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  enroll(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
    @Body() body: DiscipleshipMemberDto,
  ) {
    return this.discipleship.enroll(churchId, user.userId, codeOf(code), body.memberId);
  }

  @Post('classes/:code/start')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  start(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
    @Body() body: DiscipleshipEnrollmentDto,
  ) {
    return this.discipleship.startStudent(churchId, user.userId, codeOf(code), body.enrollmentId);
  }

  @Post('classes/:code/advance')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  advance(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
    @Body() body: DiscipleshipEnrollmentDto,
  ) {
    return this.discipleship.advanceStudent(churchId, user.userId, codeOf(code), body.enrollmentId);
  }

  @Post('classes/:code/confirm')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  confirm(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
    @Body() body: DiscipleshipEnrollmentDto,
  ) {
    return this.discipleship.confirm(churchId, user.userId, codeOf(code), body.enrollmentId);
  }

  @Put('classes/:code/lessons')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  saveLessons(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
    @Body() body: SaveDiscipleshipLessonsDto,
  ) {
    return this.discipleship.saveLessons(churchId, user.userId, codeOf(code), body.lessons);
  }

  @Post('classes/:code/lessons/import')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  importLessons(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
    @Body() body: ImportDiscipleshipLessonsDto,
  ) {
    return this.discipleship.importLessons(churchId, user.userId, codeOf(code), body.text);
  }

  @Post('classes/:code/teachers')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  assignTeacher(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
    @Body() body: DiscipleshipUserDto,
  ) {
    return this.discipleship.assignTeacher(churchId, user.userId, codeOf(code), body.userId);
  }

  @Delete('classes/:code/teachers/:userId')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  removeTeacher(
    @ChurchId() churchId: string,
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
    @Param('userId', ParseUUIDPipe) teacherUserId: string,
  ) {
    return this.discipleship.removeTeacher(churchId, user.userId, codeOf(code), teacherUserId);
  }

  @Post('leaders')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  grantLeader(@ChurchId() churchId: string, @CurrentUser() user: AuthUser, @Body() body: DiscipleshipUserDto) {
    return this.discipleship.grantLeader(churchId, user.userId, body.userId);
  }
}
