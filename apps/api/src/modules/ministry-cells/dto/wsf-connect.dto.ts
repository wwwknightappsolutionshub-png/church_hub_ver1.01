import { IsISO8601, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : value;
}

export class OpenWsfThreadDto {
  @IsUUID()
  recipientUserId!: string;
}

export class SendWsfMessageDto {
  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  body!: string;
}

export class SendWsfInviteDto {
  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  body!: string;

  @IsOptional()
  @IsISO8601()
  sendAt?: string;
}

export class AssignWsfContactDto {
  @IsUUID()
  userId!: string;
}
