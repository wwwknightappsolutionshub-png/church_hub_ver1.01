import type { ChurchTenantModuleId } from './tenant-modules';

export const MODULE_TOUR_IDS = [
  'establishment',
  'outreach',
  'ministryCells',
  'analytics',
  'serviceUnitReporting',
  'membership',
  'settings',
] as const;

export type ModuleTourId = (typeof MODULE_TOUR_IDS)[number];

/** Bump a tour id version when UI/copy changes so dismissed users are offered the tour again. */
export const MODULE_TOUR_VERSIONS: Record<ModuleTourId, number> = {
  establishment: 2,
  outreach: 2,
  ministryCells: 2,
  analytics: 2,
  serviceUnitReporting: 1,
  membership: 2,
  settings: 2,
};

/** When set, tour is hidden if tenant module flag is false. Analytics has no flag. */
export const MODULE_TOUR_TENANT_MODULE: Partial<Record<ModuleTourId, ChurchTenantModuleId>> = {
  establishment: 'followUp',
  outreach: 'outreach',
  ministryCells: 'ministryCells',
  membership: 'membership',
  settings: 'settings',
};

export function isModuleTourId(value: string): value is ModuleTourId {
  return (MODULE_TOUR_IDS as readonly string[]).includes(value);
}