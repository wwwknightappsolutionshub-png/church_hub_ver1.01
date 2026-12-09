import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ChurchChopPoolSubmissionStatus } from '@prisma/client';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_COUNT = 50_000;

export class CreateChurchChopPoolSubmissionDto {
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

  @IsString()
  @MinLength(16)
  @MaxLength(128)
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'deviceKey must use letters, numbers, underscore, or hyphen only',
  })
  deviceKey!: string;
}

export class AcceptChurchChopPoolSubmissionDto {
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

export class DeclineChurchChopPoolSubmissionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  declineReason?: string;
}

export class ListChurchChopPoolQueryDto {
  @IsOptional()
  @IsString()
  status?: ChurchChopPoolSubmissionStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}