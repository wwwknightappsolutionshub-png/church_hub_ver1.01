import { CellIncidentSeverity } from '@prisma/client';
import { SubmitCellIncidentSchema } from '@church-hub/shared-types';
import { IsIn, IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { Transform } from 'class-transformer';

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : value;
}

export class SubmitCellIncidentDto {
  @IsIn(['EVENT', 'WELFARE'])
  kind!: 'EVENT' | 'WELFARE';

  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title!: string;

  @Transform(({ value }) => trimString(value))
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  description!: string;

  @ValidateIf((o: SubmitCellIncidentDto) => o.kind === 'WELFARE')
  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
  severity?: CellIncidentSeverity;
}

export function parseSubmitCellIncident(body: unknown) {
  return SubmitCellIncidentSchema.safeParse(body);
}