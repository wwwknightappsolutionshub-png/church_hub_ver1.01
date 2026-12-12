import {
  DELEGABLE_DASHBOARD_MODULES,
  DELEGABLE_MODULE_KEYS,
  type DelegableDashboardModule,
} from '@church-hub/shared-types';

export { DELEGABLE_MODULE_KEYS };
export type DelegableModuleKey = (typeof DELEGABLE_MODULE_KEYS)[number];

export const GRANT_LEADER_ROLES = [
  'UNIT_ADMIN',
  'ESTABLISHMENT',
  'WORKFORCE',
  'CELL_LEADER',
  'PROVINCIAL_PASTOR',
] as const;

export type GrantLeaderRole = (typeof GRANT_LEADER_ROLES)[number];

/** API route prefix → dashboard module key (deny-by-grant on ModuleAccessGuard). */
export const API_PATH_MODULE: ReadonlyArray<readonly [string, string]> = [
  ['/follow-up', '/dashboard/establishment'],
  ['/discipleship', '/dashboard/discipleship'],
  ['/service-units', '/dashboard/service-units'],
  ['/youth', '/dashboard/youth'],
  ['/devotional-hub', '/dashboard/devotional-hub'],
  ['/communications/pastor-reports', '/dashboard/pastor-reports'],
  ['/communications/admin-reports', '/dashboard/admin-reports'],
  ['/communications', '/dashboard/communications'],
  ['/membership/chop-attendance', '/dashboard/chop-attendance'],
  ['/membership/analytics', '/dashboard/analytics'],
  ['/membership', '/dashboard/membership'],
  ['/outreach', '/dashboard/outreach'],
  ['/ministry-cells/ministers', '/dashboard/cell-minister'],
  ['/ministry-cells', '/dashboard/ministry-cells'],
  ['/bus', '/dashboard/bus'],
  ['/lounge', '/dashboard/lounge'],
  ['/spirify', '/dashboard/spirify'],
  ['/wisdom365', '/dashboard/wisdom365'],
  ['/member-profile', '/dashboard/profile'],
  ['/church-landing/admin', '/dashboard/church-landing'],
  ['/pastoral-care', '/dashboard/pastoral-care'],
  ['/sermon-notes', '/dashboard/sermon-notes'],
  ['/community-support', '/dashboard/community-support'],
  ['/business/mentors', '/dashboard/mentors'],
  ['/business/mentor-applications', '/dashboard/mentors'],
  ['/business/mentorships', '/dashboard/mentors'],
  ['/business/mentee-requests', '/dashboard/mentors'],
  ['/business', '/dashboard/business'],
  ['/workforce', '/dashboard/workforce'],
  ['/suggestions', '/dashboard/suggestions'],
  ['/automation', '/dashboard/automation'],
  ['/community-hub/pastor/prayer', '/dashboard/prayer-hub'],
  ['/community-hub/pastor/praise', '/dashboard/testimony-hub'],
  ['/community-hub/prayer', '/dashboard/prayer-hub'],
  ['/community-hub/praise', '/dashboard/testimony-hub'],
];

const DEPT_TOOLS_PATH = /^\/service-units\/[^/]+\/dept-tools(?:\/|$)/;

/** Shared community-hub routes whose module follows the post type, not the URL prefix. */
const HUB_POST_ROUTES = [
  /^\/community-hub\/posts\/([^/]+)(?:\/(?:like|comments))?$/,
  /^\/community-hub\/([^/]+)\/approve$/,
  /^\/community-hub\/([^/]+)$/,
] as const;

const HUB_RESERVED_IDS = new Set(['prayer', 'praise', 'pastor', 'posts']);

export function normalizeModuleApiPath(url: string): string | null {
  const raw = (url.split('?')[0] ?? '').split('#')[0] ?? '';
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (decoded.includes('..') || decoded.includes('\\') || decoded.includes('\0')) return null;
  let path = decoded.replace(/^\/api\/v1(?=\/|$)/, '').replace(/\/+/g, '/');
  if (!path.startsWith('/')) path = `/${path}`;
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  return path;
}

export function moduleKeyForApiPath(url: string): string | null {
  const path = normalizeModuleApiPath(url);
  if (!path) return null;
  if (DEPT_TOOLS_PATH.test(path)) return '/dashboard/departments';
  const ranked = [...API_PATH_MODULE].sort((a, b) => b[0].length - a[0].length);
  for (const [prefix, key] of ranked) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return key;
  }
  return null;
}

/** Post id for like, comment, approve, and update routes that are not prayer/praise prefixes. */
export function communityHubSharedPostId(url: string): string | null {
  const path = normalizeModuleApiPath(url);
  if (!path) return null;
  for (const pattern of HUB_POST_ROUTES) {
    const match = path.match(pattern);
    const postId = match?.[1];
    if (!postId || HUB_RESERVED_IDS.has(postId)) continue;
    return postId;
  }
  return null;
}

/**
 * Static prefixes win. Shared post routes use the loaded post type.
 * A missing post returns null so the controller can 404. An unknown type returns `deny`.
 */
export async function resolveModuleKeyForApiPath(
  url: string,
  lookupHubPost?: (postId: string) => Promise<string | null>,
): Promise<string | null | 'deny'> {
  const key = moduleKeyForApiPath(url);
  if (key) return key;
  const postId = communityHubSharedPostId(url);
  if (!postId) return null;
  if (!lookupHubPost) return 'deny';
  const type = await lookupHubPost(postId);
  if (type == null) return null;
  if (type === 'PRAYER') return '/dashboard/prayer-hub';
  if (type === 'PRAISE') return '/dashboard/testimony-hub';
  return 'deny';
}

export function delegableModuleCatalog(): DelegableDashboardModule[] {
  return DELEGABLE_DASHBOARD_MODULES;
}