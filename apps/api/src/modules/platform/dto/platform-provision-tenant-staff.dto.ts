import { IsEmail, IsIn, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';

function trimLower(value: unknown) {
  return typeof value === 'string' ? value.trim().toLowerCase() : value;
}

export class PlatformProvisionTenantStaffDto {
  @Transform(({ value }) => trimLower(value))
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsIn(['ADMIN', 'LEAD_PASTOR'])
  kind!: 'ADMIN' | 'LEAD_PASTOR';
}