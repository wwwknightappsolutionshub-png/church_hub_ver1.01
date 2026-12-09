import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { IsOptionalFlexiblePhone } from '../../../common/decorators/is-optional-phone.decorator';
import { ASSIGNABLE_UNIT_ROLES, type AssignableUnitRole } from '../service-unit-leader-roles';

export class AssignServiceUnitMemberDto {
  @IsOptional()
  @IsUUID()
  memberId?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  lastName?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  email?: string;

  @IsOptional()
  @IsOptionalFlexiblePhone()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsIn([...ASSIGNABLE_UNIT_ROLES])
  unitRole?: AssignableUnitRole;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  designation?: string;
}

export class UpdateServiceUnitMemberDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  lastName?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  email?: string;

  @IsOptional()
  @IsOptionalFlexiblePhone()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsIn([...ASSIGNABLE_UNIT_ROLES])
  unitRole?: AssignableUnitRole;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  designation?: string;
}
