import { z } from 'zod';
import { ukPostcodeSchema } from './validation';

export const CELL_ORG_LEVEL_KEYS = ['province', 'district', 'zone'] as const;
export type CellOrgLevelKey = (typeof CELL_ORG_LEVEL_KEYS)[number];

export const CellOrgLadderLevelSchema = z.object({
  key: z.enum(CELL_ORG_LEVEL_KEYS),
  label: z.string().min(1).max(64),
  enabled: z.boolean(),
});

export const CellOrgLadderSchema = z.object({
  levels: z.array(CellOrgLadderLevelSchema).min(1),
});

export const PatchCellOrgLadderSchema = CellOrgLadderSchema;

export const DEFAULT_CELL_ORG_LADDER: z.infer<typeof CellOrgLadderSchema> = {
  levels: [
    { key: 'province', label: 'Province', enabled: false },
    { key: 'district', label: 'District', enabled: false },
    { key: 'zone', label: 'Zone', enabled: false },
  ],
};

export function orgLadderHasEnabledLevel(
  ladder: z.infer<typeof CellOrgLadderSchema>,
): boolean {
  return ladder.levels.some((l) => l.enabled);
}

export const MINISTRY_CELLS_ORG_HIERARCHY_SETTINGS_KEY = 'ministryCellsOrgHierarchy';
export const MINISTRY_CELLS_ORG_LADDER_SETTINGS_KEY = 'ministryCellsOrgLadder';

export type CellOrgUnitDto = {
  id: string;
  levelKey: CellOrgLevelKey;
  name: string;
  parentId: string | null;
  leaderUserId: string | null;
  cellProvinceId: string | null;
  referencePostcode: string | null;
  assistantUserIds: string[];
  childIds: string[];
  branchIds: string[];
};

export type CellOrgTreeDto = {
  enabled: boolean;
  ladder: z.infer<typeof CellOrgLadderSchema>;
  units: CellOrgUnitDto[];
  pendingMigrationId: string | null;
};

export const ReparentCellOrgUnitSchema = z.object({
  parentId: z.string().uuid().nullable(),
});

export const ReplaceOrgMinisterSchema = z.object({
  replacementUserId: z.string().uuid(),
});
export type ReplaceOrgMinisterInput = z.infer<typeof ReplaceOrgMinisterSchema>;

export const PatchCellOrgUnitSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  leaderUserId: z.string().uuid().nullable().optional(),
  assistantUserIds: z.array(z.string().uuid()).optional(),
  referencePostcode: z.union([ukPostcodeSchema, z.literal(''), z.null()]).optional(),
});

export const CreateCellOrgUnitSchema = z.object({
  parentId: z.string().uuid(),
  name: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().min(1).max(120)),
  referencePostcode: ukPostcodeSchema.optional(),
});
export type CreateCellOrgUnitInput = z.infer<typeof CreateCellOrgUnitSchema>;

export type PatchCellOrgUnitInput = z.infer<typeof PatchCellOrgUnitSchema>;

export const RejectCellOrgMigrationSchema = z.object({
  reason: z.string().max(500).optional(),
});

const wizardNodeName = z
  .string()
  .transform((v) => v.trim())
  .pipe(z.string().min(1).max(120));

export const CellOrgSetupWizardNodeSchema = z.object({
  clientKey: z.string().min(1).max(64),
  levelKey: z.enum(CELL_ORG_LEVEL_KEYS),
  name: wizardNodeName,
  parentClientKey: z.string().min(1).max(64).nullable(),
  cellProvinceId: z.string().uuid().nullable().optional(),
  leaderUserId: z.string().uuid().nullable().optional(),
  assistantUserIds: z.array(z.string().uuid()).optional(),
  referencePostcode: z.union([ukPostcodeSchema, z.literal(''), z.null()]).optional(),
  branchIds: z.array(z.string().uuid()).optional(),
});

export const CellOrgSetupWizardDraftSchema = z.object({
  version: z.literal(2),
  ladder: CellOrgLadderSchema,
  nodes: z.array(CellOrgSetupWizardNodeSchema),
});

export type CellOrgSetupWizardDraft = z.infer<typeof CellOrgSetupWizardDraftSchema>;
export type CellOrgSetupWizardNode = z.infer<typeof CellOrgSetupWizardNodeSchema>;

export type CellOrgSetupWizardProvinceSummary = {
  id: string;
  name: string;
  leaderUserId: string | null;
  branchCount: number;
};

export type CellOrgSetupWizardBranchSummary = {
  id: string;
  name: string;
  provinceId: string | null;
  postcode: string | null;
};

export type CellOrgSetupWizardContextDto = {
  enabled: boolean;
  draftId: string | null;
  draft: CellOrgSetupWizardDraft | null;
  ladder: z.infer<typeof CellOrgLadderSchema>;
  provinces: CellOrgSetupWizardProvinceSummary[];
  branches: CellOrgSetupWizardBranchSummary[];
};

export function parseMinistryCellsOrgFromSettings(settings: unknown): {
  enabled: boolean;
  ladder: z.infer<typeof CellOrgLadderSchema>;
} {
  const root =
    settings && typeof settings === 'object' && !Array.isArray(settings)
      ? (settings as Record<string, unknown>)
      : {};
  const enabled = root[MINISTRY_CELLS_ORG_HIERARCHY_SETTINGS_KEY] === true;
  const ladderRaw = root[MINISTRY_CELLS_ORG_LADDER_SETTINGS_KEY];
  const parsed = CellOrgLadderSchema.safeParse(ladderRaw);
  return {
    enabled,
    ladder: parsed.success ? parsed.data : DEFAULT_CELL_ORG_LADDER,
  };
}

export function levelKeyToPrisma(key: CellOrgLevelKey): 'PROVINCE' | 'DISTRICT' | 'ZONE' {
  if (key === 'province') return 'PROVINCE';
  if (key === 'district') return 'DISTRICT';
  return 'ZONE';
}

export function levelKeyFromPrisma(key: 'PROVINCE' | 'DISTRICT' | 'ZONE'): CellOrgLevelKey {
  if (key === 'PROVINCE') return 'province';
  if (key === 'DISTRICT') return 'district';
  return 'zone';
}