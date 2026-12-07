import { IsIn, IsString, MaxLength } from 'class-validator';
import { DELEGABLE_MODULE_KEYS, GRANT_LEADER_ROLES } from '../module-grant.catalog';

export class UpsertModuleGrantDto {
  @IsIn(['EMAIL', 'UNIT', 'LEADER_ROLE'])
  subjectType!: 'EMAIL' | 'UNIT' | 'LEADER_ROLE';

  @IsString()
  @MaxLength(320)
  subjectKey!: string;

  @IsIn([...DELEGABLE_MODULE_KEYS])
  moduleKey!: string;

  @IsIn(['ALLOW', 'DENY'])
  effect!: 'ALLOW' | 'DENY';
}

export const GRANT_ROLE_SET = new Set<string>(GRANT_LEADER_ROLES);
