/** WSF operations (config + hub); WSF Secretary and WSF Lead Pastor. */
export const WSF_OPERATIONS_ROLE_NAMES = ['WSF_ADMIN', 'WSF_LEAD_PASTOR'] as const;

/** Org ministers assigned via org tree + JWT (Phase: roles + command centre). */
export const WSF_ORG_MINISTER_ROLE_NAMES = [
  'WSF_PROVINCIAL_MINISTER',
  'WSF_DISTRICT_MINISTER',
  'WSF_ZONAL_MINISTER',
] as const;

export type WsfOperationsRoleName = (typeof WSF_OPERATIONS_ROLE_NAMES)[number];
export type WsfOrgMinisterRoleName = (typeof WSF_ORG_MINISTER_ROLE_NAMES)[number];

export function isWsfOperationsRole(roles: string[] | undefined | null): boolean {
  const set = new Set(roles ?? []);
  return WSF_OPERATIONS_ROLE_NAMES.some((r) => set.has(r));
}

/** @deprecated Prefer `WSF_PROVINCIAL_MINISTER` synced from province / org-tree leadership. */
export const LEGACY_PROVINCIAL_LEADER_ROLE = 'PROVINCIAL_LEADER';

export function isWsfOrgMinisterRole(role: string): role is WsfOrgMinisterRoleName {
  return (WSF_ORG_MINISTER_ROLE_NAMES as readonly string[]).includes(role);
}

export function hasWsfOrgMinisterRole(roles: string[] | undefined | null): boolean {
  const set = new Set(roles ?? []);
  return WSF_ORG_MINISTER_ROLE_NAMES.some((r) => set.has(r));
}

/** Users eligible to be assigned as a legacy province leader (dual-read during migration). */
export function isProvincialLeaderAssignableRole(role: string): boolean {
  return role === LEGACY_PROVINCIAL_LEADER_ROLE || role === 'WSF_PROVINCIAL_MINISTER';
}

export const PROVINCIAL_LEADER_ASSIGNABLE_ROLE_NAMES = [
  LEGACY_PROVINCIAL_LEADER_ROLE,
  'WSF_PROVINCIAL_MINISTER',
] as const;

export const DISTRICT_LEADER_ASSIGNABLE_ROLE_NAMES = ['WSF_DISTRICT_MINISTER'] as const;

export const ZONAL_LEADER_ASSIGNABLE_ROLE_NAMES = ['WSF_ZONAL_MINISTER'] as const;

export function orgMinisterAssignableRoleNames(
  level: 'province' | 'district' | 'zone',
): readonly string[] {
  if (level === 'province') return PROVINCIAL_LEADER_ASSIGNABLE_ROLE_NAMES;
  if (level === 'district') return DISTRICT_LEADER_ASSIGNABLE_ROLE_NAMES;
  return ZONAL_LEADER_ASSIGNABLE_ROLE_NAMES;
}

/** Default landing on `/dashboard/wsf` — not church ADMIN/PASTOR staff bucket. */
export function shouldDefaultToWsfCommandCentre(input: {
  userRoles?: string[];
  isChurchStaff?: boolean;
}): boolean {
  if (input.isChurchStaff) return false;
  return isWsfOperationsRole(input.userRoles);
}