import { z } from 'zod';
import type { CellOrgLevelKey } from './ministry-cells-org';

export const OrgRollupsQuerySchema = z.object({
  from: z.string().min(1).optional(),
  to: z.string().min(1).optional(),
});

export type OrgRollupBranchRow = {
  branchId: string;
  name: string;
  memberCount: number;
  avgAttendance: number;
  reportCompliance: number;
};

export type OrgRollupUnitRow = {
  orgUnitId: string;
  levelKey: CellOrgLevelKey;
  name: string;
  branchCount: number;
  memberCount: number;
  avgAttendance: number;
  reportCompliance: number;
  branches: OrgRollupBranchRow[];
};

export type MinistryCellsOrgRollupsDto = {
  orgHierarchyEnabled: boolean;
  from: string;
  to: string;
  units: OrgRollupUnitRow[];
};