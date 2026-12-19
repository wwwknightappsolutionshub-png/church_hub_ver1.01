import type { CellOrgLevelKey } from '@church-hub/shared-types';

/** True when org hierarchy is on and the ladder has units for assigning ministers at this level. */
export function isOrgStructureReadyForMinisterLevel(
  level: 'province' | 'district' | 'zone',
  orgHierarchyEnabled: boolean | undefined,
  units: ReadonlyArray<{ levelKey: CellOrgLevelKey }> | undefined,
): boolean {
  if (!orgHierarchyEnabled) return false;
  const list = units ?? [];
  if (list.length === 0) return false;
  if (level === 'province') return list.some((u) => u.levelKey === 'province');
  if (level === 'district') return list.some((u) => u.levelKey === 'district');
  return list.some((u) => u.levelKey === 'zone');
}