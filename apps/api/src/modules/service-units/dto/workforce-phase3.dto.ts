import { IsISO8601, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateWorkforceMeetingDto {
  @IsUUID()
  serviceUnitId!: string;

  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title!: string;

  @IsISO8601()
  startsAt!: string;

  @IsOptional()
  @Transform(({ value }) => trimString(value))
  @IsString()
  @MaxLength(160)
  location?: string;
}

export class OpenWorkforceThreadDto {
  @IsUUID()
  recipientUserId!: string;
}

export class SendWorkforceMessageDto {
  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  body!: string;
}
