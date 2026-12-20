import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

function trimLower(value: unknown) {
  return typeof value === 'string' ? value.trim().toLowerCase() : value;
}

export class ForgotPasswordDto {
  @Transform(({ value }) => trimLower(value))
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase().slice(0, 64) : value,
  )
  @IsString()
  @MaxLength(64)
  churchSlug?: string;
}

export class RequestMagicLinkDto {
  @Transform(({ value }) => trimLower(value))
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase().slice(0, 64) : value,
  )
  @IsString()
  @MaxLength(64)
  churchSlug?: string;
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(32)
  @MaxLength(128)
  token!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  newPassword!: string;
}

export class PasswordResetTokenDto {
  @IsString()
  @MinLength(32)
  @MaxLength(128)
  token!: string;
}

export class ConsumeMagicLinkDto {
  @IsString()
  @MinLength(32)
  @MaxLength(128)
  token!: string;
}
