import type { CellFormKind } from '@prisma/client';

/** Cell report form kinds that roll into org weekly packages. */
export const CELL_PACKAGE_ROLLUP_FORM_KINDS: CellFormKind[] = [
  'WEEKLY_REPORT',
  'MONTHLY_CELL_REPORT',
  'QUARTERLY_CELL_REPORT',
];