import {
  LEGACY_WORKFORCE_UNIT_NAME,
  WORKFORCE_OVERSIGHT_UNIT_NAME,
} from '@church-hub/shared-types';
import type { OversightMenuMode } from '@/lib/oversight-nav';

/** Units that use Establishment leader sidebar when acting as that unit. */
export const ESTABLISHMENT_SIDEBAR_UNIT_NAMES = [
  'Follow-up',
  'Harvesters Squad',
  'Prayer Squad',
] as const;

export function isWorkforceOversightUnitName(name: string): boolean {
  return (
    name === WORKFORCE_OVERSIGHT_UNIT_NAME ||
    name === LEGACY_WORKFORCE_UNIT_NAME ||
    name === 'Workforce'
  );
}

export type UnitActAsMenuMode = Extract<
  OversightMenuMode,
  'workforce' | 'establishment' | 'unit-leader'
>;

export function menuModeForUnitName(unitName: string): UnitActAsMenuMode {
  if (isWorkforceOversightUnitName(unitName)) return 'workforce';
  if ((ESTABLISHMENT_SIDEBAR_UNIT_NAMES as readonly string[]).includes(unitName)) {
    return 'establishment';
  }
  return 'unit-leader';
}

export function defaultRouteForUnitActAs(unitId: string, unitName: string): string {
  const mode = menuModeForUnitName(unitName);
  if (mode === 'workforce') return '/dashboard/workforce/overview';
  if (mode === 'establishment') return '/dashboard/establishment';
  return `/dashboard/service-units/${unitId}`;
}