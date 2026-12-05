import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsString, IsUUID, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { Transform } from 'class-transformer';

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : value;
}

export class DiscipleshipMemberDto {
  @IsUUID()
  memberId!: string;
}

export class DiscipleshipUserDto {
  @IsUUID()
  userId!: string;
}

export class DiscipleshipEnrollmentDto {
  @IsUUID()
  enrollmentId!: string;
}

export class DiscipleshipLessonDto {
  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : ''))
  @IsString()
  @MaxLength(8000)
  body!: string;
}

export class SaveDiscipleshipLessonsDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => DiscipleshipLessonDto)
  lessons!: DiscipleshipLessonDto[];
}

export class ImportDiscipleshipLessonsDto {
  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(1)
  @MaxLength(100000)
  text!: string;
}
