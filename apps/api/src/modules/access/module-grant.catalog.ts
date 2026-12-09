/** Pages an admin may show or hide. Privileged consoles are absent on purpose. */
export const DELEGABLE_MODULE_KEYS = [
  '/dashboard/establishment',
  '/dashboard/service-units',
  '/dashboard/discipleship',
  '/dashboard/lounge',
  '/dashboard/prayer-hub',
  '/dashboard/testimony-hub',
  '/dashboard/suggestions',
  '/dashboard/devotional-hub',
  '/dashboard/youth',
  '/dashboard/communications',
  '/dashboard/chop-attendance',
] as const;

export const GRANT_LEADER_ROLES = [
  'UNIT_ADMIN',
  'ESTABLISHMENT',
  'WORKFORCE',
  'CELL_LEADER',
  'PROVINCIAL_PASTOR',
] as const;

export type DelegableModuleKey = (typeof DELEGABLE_MODULE_KEYS)[number];
export type GrantLeaderRole = (typeof GRANT_LEADER_ROLES)[number];

export const API_PATH_MODULE: ReadonlyArray<readonly [string, DelegableModuleKey]> = [
  ['/follow-up', '/dashboard/establishment'],
  ['/discipleship', '/dashboard/discipleship'],
  ['/service-units', '/dashboard/service-units'],
  ['/youth', '/dashboard/youth'],
  ['/devotional-hub', '/dashboard/devotional-hub'],
  ['/communications', '/dashboard/communications'],
  ['/membership/chop-attendance', '/dashboard/chop-attendance'],
];

export function moduleKeyForApiPath(url: string): DelegableModuleKey | null {
  const path = (url.split('?')[0] ?? '').replace(/^\/api\/v1/, '');
  for (const [prefix, key] of API_PATH_MODULE) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return key;
  }
  return null;
}
