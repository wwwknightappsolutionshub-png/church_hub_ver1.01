import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_COUNT = 50_000;

export class CreateChurchChopAttendanceDto {
  @IsString()
  @Matches(DATE_ONLY, { message: 'meetingDate must be YYYY-MM-DD' })
  meetingDate!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_COUNT)
  maleCount!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_COUNT)
  femaleCount!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_COUNT)
  childrenCount!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_COUNT)
  testifiersCount!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_COUNT)
  firstTimersCount!: number;
}

export class UpdateChurchChopAttendanceDto {
  @IsOptional()
  @IsString()
  @Matches(DATE_ONLY, { message: 'meetingDate must be YYYY-MM-DD' })
  meetingDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_COUNT)
  maleCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_COUNT)
  femaleCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_COUNT)
  childrenCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_COUNT)
  testifiersCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_COUNT)
  firstTimersCount?: number;
}