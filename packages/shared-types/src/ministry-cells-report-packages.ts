import { z } from 'zod';

export const ReportPackagePeriodStartSchema = z.object({
  periodStart: z.string().min(1),
  orgUnitId: z.string().uuid(),
});

export type CellReportPackageLevelDto = 'zone' | 'district' | 'province';
export type CellReportPackagePeriodDto = 'weekly' | 'quarterly';
export type CellReportPackageStatusDto = 'draft' | 'submitted' | 'returned';

export const ReturnCellReportPackageSchema = z.object({
  reason: z.string().min(3).max(2000),
});

export const MINISTRY_CELLS_REPORT_PACKAGE_SLA_SETTINGS_KEY = 'ministryCellsReportPackageSla';

export const MinistryCellsReportPackageSlaSchema = z.object({
  /** Days after week ends before a zone weekly package is overdue. */
  weeklyPackageDueDaysAfterWeekEnd: z.number().int().min(1).max(30).default(3),
  /** Days after week ends before each cell WEEKLY_REPORT is overdue. */
  branchWeeklyReportDueDaysAfterWeekEnd: z.number().int().min(1).max(30).default(5),
  /** Email digest on package submit (in addition to in-app). */
  emailDigestOnSubmit: z.boolean().default(true),
});

export type MinistryCellsReportPackageSla = z.infer<typeof MinistryCellsReportPackageSlaSchema>;

export function parseReportPackageSlaFromSettings(settings: unknown): MinistryCellsReportPackageSla {
  const root =
    settings && typeof settings === 'object' && !Array.isArray(settings)
      ? (settings as Record<string, unknown>)
      : {};
  const raw = root[MINISTRY_CELLS_REPORT_PACKAGE_SLA_SETTINGS_KEY];
  const parsed = MinistryCellsReportPackageSlaSchema.safeParse(raw);
  return parsed.success ? parsed.data : MinistryCellsReportPackageSlaSchema.parse({});
}

export type CellReportPackageItemDto = {
  id: string;
  itemType: 'branch_report' | 'child_package';
  branchReportId: string | null;
  childPackageId: string | null;
  label: string;
  branchName: string | null;
  submittedAt: string | null;
};

export type CellReportPackageDto = {
  id: string;
  orgUnitId: string;
  orgUnitName: string;
  levelKey: CellReportPackageLevelDto;
  periodKind: CellReportPackagePeriodDto;
  periodStart: string;
  periodEnd: string;
  status: CellReportPackageStatusDto;
  summary: Record<string, unknown>;
  submittedAt: string | null;
  onBehalf: boolean;
  returnedAt: string | null;
  returnReason: string | null;
  items: CellReportPackageItemDto[];
};

export type CellReportPackageListDto = {
  orgHierarchyEnabled: boolean;
  packages: Omit<CellReportPackageDto, 'items'>[];
};