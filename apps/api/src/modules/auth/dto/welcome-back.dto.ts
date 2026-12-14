import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';

export class WelcomeBackProbeDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase().slice(0, 254) : value,
  )
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(254)
  email!: string;

  /** Honeypot — must stay empty (validated in service). */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  companyWebsite?: string;
}