import { WORKFORCE_OVERSIGHT_UNIT_NAME } from '@church-hub/shared-types';
import { isUnitDeputyRole } from '../service-units/service-unit-leader-roles';

export type OversightUnitRow = {
  id: string;
  name: string;
  isUnitAdmin: boolean;
  role: string | null;
};

/**
 * Split a member's active units into Workforce leadership vs every other unit
 * they belong to. Membership in the oversight unit alone does not grant the menu.
 */
export function splitOversightUnits(units: OversightUnitRow[]): {
  workforceLeaderUnitIds: string[];
  otherServiceUnitIds: string[];
} {
  const workforceLeaderUnitIds: string[] = [];
  const otherServiceUnitIds: string[] = [];
  for (const unit of units) {
    const workforceName =
      unit.name === WORKFORCE_OVERSIGHT_UNIT_NAME || unit.name === 'Workforce' || unit.name === 'Elders Team';
    const leadsWorkforce = workforceName && (unit.isUnitAdmin || isUnitDeputyRole(unit.role));
    if (leadsWorkforce) workforceLeaderUnitIds.push(unit.id);
    else if (!workforceName) otherServiceUnitIds.push(unit.id);
  }
  return { workforceLeaderUnitIds, otherServiceUnitIds };
}
