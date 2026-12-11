import type { EstablishmentAccess } from '@/lib/establishment-access';
import { isChurchLeadershipRole } from '@/lib/session-role';

/** Full Outreach command centre on phone/tablet (stats, campaigns, map, import). */
export function hasOutreachManagerMobileView(input: {
  userRoles?: string[];
  memberRoles?: string[];
  establishmentAccess?: EstablishmentAccess;
  establishmentLeaderUnitIds?: string[];
  workforceLeaderUnitIds?: string[];
  workforceReportingUnitIds?: string[];
}): boolean {
  const userRoles = input.userRoles ?? [];
  if (isChurchLeadershipRole(userRoles)) return true;

  const memberRoles = input.memberRoles ?? [];
  if (memberRoles.includes('EVANGELIST')) return true;

  const mode = input.establishmentAccess?.mode;
  if (mode === 'manager' || mode === 'worker') return true;

  if ((input.establishmentLeaderUnitIds?.length ?? 0) > 0) return true;
  if ((input.workforceLeaderUnitIds?.length ?? 0) > 0) return true;
  if ((input.workforceReportingUnitIds?.length ?? 0) > 0) return true;

  return false;
}