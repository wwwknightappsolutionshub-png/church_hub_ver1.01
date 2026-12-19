import type { CellOrgLevelKey } from '@church-hub/shared-types';

/** Province green, district blue, zone orange — cells use red in drag board. */
export function orgLevelRowClass(levelKey: CellOrgLevelKey): string {
  switch (levelKey) {
    case 'province':
      return 'border-emerald-500/70 bg-emerald-50/90 dark:bg-emerald-950/30';
    case 'district':
      return 'border-blue-500/70 bg-blue-50/90 dark:bg-blue-950/30';
    case 'zone':
      return 'border-orange-500/70 bg-orange-50/90 dark:bg-orange-950/30';
    default:
      return 'border-border bg-card';
  }
}

export function orgLevelLabelClass(levelKey: CellOrgLevelKey): string {
  switch (levelKey) {
    case 'province':
      return 'text-emerald-800 dark:text-emerald-200';
    case 'district':
      return 'text-blue-800 dark:text-blue-200';
    case 'zone':
      return 'text-orange-800 dark:text-orange-200';
    default:
      return 'text-muted-foreground';
  }
}

export const cellBranchChipClass =
  'border-red-500/70 bg-red-50/90 text-red-900 dark:bg-red-950/40 dark:text-red-100';