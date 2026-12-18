import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  MinLength,
  Equals,
} from 'class-validator';
import { Transform } from 'class-transformer';

function trimLower(value: unknown) {
  return typeof value === 'string' ? value.trim().toLowerCase() : value;
}

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : value;
}

export class RegisterStartDto {
  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  churchName!: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value !== 'string') return undefined;
    const s = value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return s || undefined;
  })
  @IsString()
  @MaxLength(64)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'Slug must use lowercase letters, numbers, and hyphens',
  })
  churchSlug?: string;

  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName!: string;

  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName!: string;

  @Transform(({ value }) => trimLower(value))
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;

  @IsBoolean()
  @Equals(true, { message: 'You must accept the Terms of Service' })
  acceptedTerms!: boolean;

  @IsBoolean()
  @Equals(true, { message: 'You must accept the Privacy Policy' })
  acceptedPrivacy!: boolean;

  @IsOptional()
  @IsBoolean()
  acceptedMarketing?: boolean;
}

export class RegisterVerifyDto {
  @IsUUID()
  registrationId!: string;

  @Transform(({ value }) => String(value ?? '').replace(/\D/g, '').slice(0, 6))
  @IsString()
  @Length(6, 6)
  otp!: string;
}

export class LoginDto {
  @Transform(({ value }) => trimLower(value))
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase().slice(0, 64) : value,
  )
  @IsString()
  @MaxLength(64)
  churchSlug?: string;
}

export class Login2faVerifyDto {
  @IsUUID()
  challengeId!: string;

  @Transform(({ value }) => String(value ?? '').replace(/\D/g, '').slice(0, 6))
  @IsString()
  @Length(6, 6)
  otp!: string;
}
