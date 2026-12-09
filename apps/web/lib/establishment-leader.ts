import type { EstablishmentAccess } from '@/lib/establishment-access';

/** Volunteer primary leader on Follow-up / Harvesters (not church ADMIN/PASTOR). */
export function isEstablishmentVolunteerManager(
  access: EstablishmentAccess,
  isChurchStaff: boolean,
  establishmentLeaderUnitIds: string[] | undefined | null,
): boolean {
  if (isChurchStaff) return false;
  if (access.mode !== 'manager') return false;
  return (establishmentLeaderUnitIds ?? []).length > 0;
}