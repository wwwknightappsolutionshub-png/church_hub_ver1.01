import type { LucideIcon } from 'lucide-react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  CalendarDays,
  ClipboardList,
  Coffee,
  Disc3,
  Heart,
  HandHeart,
  HeartHandshake,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Mail,
  Megaphone,
  MessageSquare,
  Radio,
  ScrollText,
  Sunrise,
  Inbox,
  FileText,
  LayoutTemplate,
  Sparkles,
  Star,
  Network,
  Settings,
  Zap,
  UserCircle,
  UserCog,
  UserPlus,
  Users,
  Lightbulb,
} from 'lucide-react';
import { DISCIPLESHIP_CLASS_SECTIONS, type ChurchTenantModulesMap } from '@church-hub/shared-types';
import type { ModuleGateAccess, ModuleGateType } from '@/lib/module-gates';
import { filterNavByTenantModules } from '@/lib/tenant-modules';

export interface DashboardNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  /** Gated by membership — omitted from nav when user lacks access */
  gate?: ModuleGateType;
  requiresStaffManage?: boolean;
  /** Church ADMIN or PASTOR */
  requiresChurchLeadership?: boolean;
  /** PASTOR user role only (excludes church ADMIN-only users) */
  requiresPastor?: boolean;
  /** Church ADMIN user role only */
  requiresChurchAdmin?: boolean;
  /** Church ADMIN or PASTOR (leadership reports inbox) */
  requiresLeadershipReports?: boolean;
  /** Church admin, pastor, or department unit leader/admin */
  requiresDepartmentTools?: boolean;
  /** Pending CHOP pool count (admin/pastor inbox). */
  navBadge?: number;
}

/** Visible to every signed-in church user (not gated by role or tenant module flag). */
export const OUTREACH_NAV_ITEM: DashboardNavItem = {
  href: '/dashboard/outreach',
  label: 'Outreach',
  icon: Megaphone,
};

/**
 * Member work modules — pinned above Community (Outreach → Establishment → unit hub).
 * Not listed under the Community accordion.
 */
export const MEMBER_WORK_NAV: DashboardNavItem[] = [
  OUTREACH_NAV_ITEM,
  {
    href: '/dashboard/establishment',
    label: 'Establishment',
    icon: HeartHandshake,
    gate: 'followUp',
  },
  { href: '/dashboard/service-units', label: 'Service Unit Hub', icon: Layers, gate: 'serviceUnitHub' },
];

/** Open to all signed-in church users (Community section). */
export const OPEN_MEMBER_NAV: DashboardNavItem[] = [
  { href: '/dashboard/lounge', label: 'Lounge', icon: Coffee, exact: false },
  {
    href: '/dashboard/chop-attendance',
    label: 'Morning Prayer (CHOP)',
    icon: HandHeart,
    gate: 'chopAttendance',
  },
  { href: '/dashboard/prayer-hub', label: 'Prayer Hub', icon: Heart },
  { href: '/dashboard/testimony-hub', label: 'Testimony Hub', icon: Star },
  { href: '/dashboard/suggestions', label: 'Suggestions', icon: Lightbulb },
  { href: '/dashboard/devotional-hub', label: 'Devotional Hub', icon: BookOpen },
  { href: '/dashboard/wisdom365', label: 'Wisdom365+', icon: Sunrise },
  { href: '/dashboard/youth', label: 'Youth Hub', icon: Sparkles },
  { href: '/dashboard/business', label: 'Kingdom Konnect', icon: Briefcase },
  { href: '/dashboard/spirify', label: 'Spirify', icon: Disc3 },
];

/** Membership-gated items that stay in Community (or account). */
export const GATED_MEMBER_COMMUNITY_NAV: DashboardNavItem[] = [
  { href: '/dashboard/sermon-notes', label: 'Sermon Note', icon: ScrollText, gate: 'sermonNote' },
  { href: '/dashboard/ministry-cells', label: 'Ministry/Cells', icon: Network, gate: 'ministryCells' },
  // Departments hub stays at /dashboard/departments (and via Service Unit tools) but is hidden from menus.
  { href: '/dashboard/profile', label: 'My Profile', icon: UserCircle, gate: 'profile' },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

/** @deprecated Prefer MEMBER_WORK_NAV + GATED_MEMBER_COMMUNITY_NAV */
export const GATED_MEMBER_NAV: DashboardNavItem[] = [
  ...MEMBER_WORK_NAV,
  ...GATED_MEMBER_COMMUNITY_NAV,
];

export const MEMBER_COMMUNITY_NAV: DashboardNavItem[] = [
  ...OPEN_MEMBER_NAV,
  ...GATED_MEMBER_COMMUNITY_NAV,
];

export const MEMBER_NAV: DashboardNavItem[] = [...MEMBER_WORK_NAV, ...MEMBER_COMMUNITY_NAV];

/** Admin & pastor — Section 1: Leadership */
export const STAFF_LEADERSHIP_NAV: DashboardNavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, exact: true },
  OUTREACH_NAV_ITEM,
  { href: '/dashboard/establishment', label: 'Establishment', icon: HeartHandshake },
  {
    href: '/dashboard/ministry-cells',
    label: 'Ministry/Cells',
    icon: Network,
    requiresChurchLeadership: true,
  },
  { href: '/dashboard/service-units', label: 'Service Unit Hub', icon: Layers },
  { href: '/dashboard/membership/members', label: 'Congregants', icon: Users },
  {
    href: '/dashboard/chop-attendance',
    label: 'Morning Prayer (CHOP)',
    icon: HandHeart,
  },
  {
    href: '/dashboard/community-support',
    label: 'Job Request',
    icon: Briefcase,
    requiresChurchLeadership: true,
  },
  {
    href: '/dashboard/mentors',
    label: 'Mentorship',
    icon: HandHeart,
    requiresChurchLeadership: true,
  },
  {
    href: '/dashboard/pastoral-care',
    label: 'Pastoral Care',
    icon: Heart,
    requiresPastor: true,
  },
  {
    href: '/dashboard/automation',
    label: 'Automations',
    icon: Zap,
    requiresChurchLeadership: true,
  },
  {
    href: '/dashboard/analytics',
    label: 'Analytics',
    icon: BarChart3,
    requiresChurchLeadership: true,
  },
  {
    href: '/dashboard/service-unit-reporting',
    label: 'Service Unit Reporting',
    icon: ClipboardList,
    requiresLeadershipReports: true,
  },
  {
    href: '/dashboard/church-reports',
    label: 'Church reports',
    icon: Inbox,
    requiresLeadershipReports: true,
  },
  { href: '/dashboard/staff', label: 'Church Officers', icon: UserCog, requiresStaffManage: true },
  { href: '/dashboard/communications', label: 'Communication Hub', icon: Radio },
  {
    href: '/dashboard/sermon-notes',
    label: 'Sermon Note',
    icon: ScrollText,
    requiresPastor: true,
  },
  {
    href: '/dashboard/church-landing',
    label: 'Church landing',
    icon: LayoutTemplate,
    requiresChurchLeadership: true,
  },
  {
    href: '/dashboard/support',
    label: 'Support',
    icon: LifeBuoy,
    requiresChurchLeadership: true,
  },
  { href: '/dashboard/profile', label: 'Profile', icon: UserCircle },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

/**
 * Unit Leader / unit admin (not full church ADMIN/PASTOR staff) — Leadership strip.
 * Service Unit Hub is the primary workspace; Community stays available but separate.
 */
export const UNIT_ADMIN_LEADERSHIP_NAV: DashboardNavItem[] = [
  { href: '/dashboard/service-units', label: 'Service Unit Hub', icon: Layers },
  { href: '/dashboard/profile', label: 'Profile', icon: UserCircle },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

/** Follow-up / Harvesters primary unit leader — focused Establishment workspace. */
/** Workforce unit admin, assistant, and secretary. Profile and Settings stay on this list. */
export const WORKFORCE_LEADER_NAV: DashboardNavItem[] = [
  { href: '/dashboard/workforce/overview', label: 'Overview', icon: LayoutDashboard },
  { href: '/dashboard/workforce/calendar', label: 'Calendar', icon: CalendarDays },
  { href: '/dashboard/workforce/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/dashboard/workforce/attendance', label: 'Units Attendance Report', icon: ClipboardList },
  { href: '/dashboard/workforce/meeting-reports', label: 'Unit Meeting Reports', icon: FileText },
  { href: '/dashboard/workforce/message-templates', label: 'Message Templates', icon: Mail },
  { href: '/dashboard/workforce/messages', label: 'Messages', icon: MessageSquare },
  { href: '/dashboard/workforce/notifications', label: 'Notifications', icon: Bell },
  { href: '/dashboard/profile', label: 'Profile', icon: UserCircle },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

export const DISCIPLESHIP_SECTION_CODE: Record<string, string> = Object.fromEntries(
  DISCIPLESHIP_CLASS_SECTIONS.map((section) => [section.id, section.code]),
);

export function canSeeDiscipleshipMenu(input: {
  isChurchStaff?: boolean;
  isEstablishmentLeader?: boolean;
  workforceLeaderUnitIds?: string[];
  isProvincialPastor?: boolean;
}): boolean {
  return Boolean(
    input.isChurchStaff ||
      input.isEstablishmentLeader ||
      (input.workforceLeaderUnitIds ?? []).length > 0 ||
      input.isProvincialPastor,
  );
}

export function visibleDiscipleshipNav(showAll: boolean, teacherCodes: string[]) {
  if (showAll) return DISCIPLESHIP_NAV;
  const codes = new Set(teacherCodes);
  return DISCIPLESHIP_NAV.filter((item) => codes.has(DISCIPLESHIP_SECTION_CODE[item.href.split('/').pop() ?? '']));
}

function grantCovers(keys: string[], href: string) {
  return keys.some((key) => href === key || href.startsWith(`${key}/`));
}

export function withOutreachNavItem(items: DashboardNavItem[]): DashboardNavItem[] {
  if (
    items.some(
      (item) => item.href === '/dashboard/outreach' || item.href.startsWith('/dashboard/outreach/'),
    )
  ) {
    return items;
  }
  return [OUTREACH_NAV_ITEM, ...items];
}

export function applyModuleGrantNav(
  items: DashboardNavItem[],
  grants?: { allow: string[]; deny: string[] },
) {
  const withOutreach = withOutreachNavItem(items);
  if (!grants) return withOutreach;
  const visible = withOutreach.filter(
    (item) =>
      item.href === '/dashboard/outreach' ||
      item.href.startsWith('/dashboard/outreach/') ||
      !grantCovers(grants.deny, item.href),
  );
  const present = new Set(visible.map((item) => item.href));
  const catalog = [...MEMBER_WORK_NAV, ...OPEN_MEMBER_NAV];
  const extras = grants.allow
    .filter((key) => key !== '/dashboard/discipleship' && !grantCovers(grants.deny, key) && !present.has(key))
    .flatMap((key) => {
      const item = catalog.find((entry) => entry.href === key);
      return item ? [item] : [];
    });
  return [...extras, ...visible];
}

export const DISCIPLESHIP_NAV: DashboardNavItem[] = DISCIPLESHIP_CLASS_SECTIONS.map((section) => ({
  href: `/dashboard/discipleship/${section.id}`,
  label: section.label,
  icon: BookOpen,
}));

/** Cell minister workspace (primary minister, assistant, secretary). */
export const CELL_MINISTER_NAV: DashboardNavItem[] = [
  { href: '/dashboard/cell-minister', label: 'Overview', icon: LayoutDashboard, exact: true },
  { href: '/dashboard/cell-minister/roll-call', label: 'Roll Call', icon: ClipboardList },
  { href: '/dashboard/cell-minister/incidents', label: 'Incidents', icon: Megaphone },
  { href: '/dashboard/cell-minister/attendance', label: 'Submit Attendance', icon: BarChart3 },
  { href: '/dashboard/cell-minister/performance', label: 'Performance', icon: Sparkles },
  { href: '/dashboard/cell-minister/connect', label: 'Connect', icon: MessageSquare },
  { href: '/dashboard/cell-minister/members', label: 'Members', icon: Users },
  { href: '/dashboard/cell-minister/calendar', label: 'Calendar', icon: CalendarDays },
  { href: '/dashboard/cell-minister/teaching', label: 'Teaching', icon: BookOpen },
  { href: '/dashboard/cell-minister/reminders', label: 'Reminders', icon: Bell },
  { href: '/dashboard/cell-minister/invite', label: 'Invite', icon: Mail },
  { href: '/dashboard/profile', label: 'Profile', icon: UserCircle },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

/** Org ministers (provincial / district / zonal JWT) — Ministry/Cells hub without command centre. */
export const MINISTRY_CELLS_ORG_NAV: DashboardNavItem[] = [
  { href: '/dashboard/ministry-cells', label: 'Ministry/Cells', icon: Network, exact: true },
  { href: '/dashboard/profile', label: 'Profile', icon: UserCircle },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

/** WSF Secretary / WSF Lead Pastor — command centre + full Ministry/Cells hub. */
export const WSF_OPERATIONS_NAV: DashboardNavItem[] = [
  { href: '/dashboard/wsf', label: 'Command Centre', icon: LayoutDashboard, exact: true },
  { href: '/dashboard/ministry-cells', label: 'Ministry/Cells', icon: Network },
  { href: '/dashboard/ministry-cells/ministers', label: 'Cell Ministers', icon: UserPlus },
  { href: '/dashboard/profile', label: 'Profile', icon: UserCircle },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

/** @deprecated Use CELL_MINISTER_NAV or WSF_OPERATIONS_NAV. */
export const WSF_LEADER_NAV: DashboardNavItem[] = CELL_MINISTER_NAV;

export const ESTABLISHMENT_UNIT_LEADER_NAV: DashboardNavItem[] = [
  { href: '/dashboard/establishment', label: 'Membership Pipeline', icon: HeartHandshake, exact: true },
  { href: '/dashboard/establishment/calendar', label: 'Calendar', icon: CalendarDays },
  { href: '/dashboard/establishment/templates', label: 'Message Templates', icon: Mail },
  { href: '/dashboard/establishment/team', label: 'Add Leader', icon: UserPlus },
  { href: '/dashboard/profile', label: 'Profile', icon: UserCircle },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

/** Admin & pastor — Section 2: Community */
export const STAFF_COMMUNITY_NAV: DashboardNavItem[] = [
  { href: '/dashboard/lounge', label: 'Lounge', icon: Coffee },
  {
    href: '/dashboard/chop-attendance',
    label: 'Morning Prayer (CHOP)',
    icon: HandHeart,
  },
  { href: '/dashboard/prayer-hub', label: 'Prayer Hub', icon: Heart },
  { href: '/dashboard/testimony-hub', label: 'Testimony Hub', icon: Star },
  { href: '/dashboard/suggestions', label: 'Suggestions', icon: Lightbulb },
  { href: '/dashboard/devotional-hub', label: 'Devotional Hub', icon: BookOpen },
  // Departments remains functional via /dashboard/departments and Service Unit workspaces; not listed in nav.
  // Outreach + Establishment live under Leadership (not duplicated here).
  { href: '/dashboard/business', label: 'Kingdom Konnect', icon: Briefcase },
  { href: '/dashboard/youth', label: 'Youth Hub', icon: Sparkles },
  { href: '/dashboard/spirify', label: 'Spirify', icon: Disc3 },
  {
    href: '/dashboard/sermon-notes',
    label: 'Sermon Note',
    icon: ScrollText,
    requiresPastor: true,
  },
];

export function filterStaffNav(
  items: DashboardNavItem[],
  opts: {
    canManageStaff: boolean;
    isChurchLeadership: boolean;
    isPastor: boolean;
    isChurchAdmin: boolean;
    canAccessDepartmentTools?: boolean;
  },
  enabledModules?: ChurchTenantModulesMap,
) {
  const roleFiltered = items.filter((item) => {
    if (item.requiresChurchAdmin && !opts.isChurchAdmin) return false;
    if (item.requiresPastor && !opts.isPastor) return false;
    if (
      item.requiresLeadershipReports &&
      !opts.isChurchAdmin &&
      !opts.isPastor
    ) {
      return false;
    }
    if (item.requiresChurchLeadership && !opts.isChurchLeadership) return false;
    if (item.requiresStaffManage && !opts.canManageStaff) return false;
    if (item.requiresDepartmentTools && !opts.canAccessDepartmentTools) return false;
    return true;
  });
  if (!enabledModules) return roleFiltered;
  return filterNavByTenantModules(roleFiltered, enabledModules);
}

export function buildVisibleStaffCommunityNav(enabledModules?: ChurchTenantModulesMap) {
  if (!enabledModules) return STAFF_COMMUNITY_NAV;
  return filterNavByTenantModules(STAFF_COMMUNITY_NAV, enabledModules);
}

export const MOBILE_TAB_HREFS = new Set([
  '/dashboard/lounge',
  '/dashboard/prayer-hub',
  '/dashboard/testimony-hub',
  '/dashboard/business',
]);

export function filterMemberNav(items: DashboardNavItem[], access: ModuleGateAccess) {
  return items.filter((item) => {
    if (!item.gate) return true;
    if (access.accessLoading) return false;
    switch (item.gate) {
      case 'followUp':
        return access.canAccessFollowUp;
      case 'serviceUnitHub':
        return access.canAccessServiceUnitHub;
      case 'profile':
        return access.canAccessMyProfile;
      case 'sermonNote':
        return access.canAccessSermonNote ?? false;
      case 'ministryCells':
        return access.canAccessMinistryCells ?? false;
      case 'departmentTools':
        return access.canAccessDepartmentTools;
      case 'chopAttendance':
        return access.canAccessChopAttendance ?? false;
      default:
        return true;
    }
  });
}

const CHOP_NAV_HREF = '/dashboard/chop-attendance';

export function withChopPoolNavBadges(
  items: DashboardNavItem[],
  pendingCount: number,
): DashboardNavItem[] {
  if (pendingCount <= 0) return items;
  return items.map((item) =>
    item.href === CHOP_NAV_HREF ? { ...item, navBadge: pendingCount } : item,
  );
}

export function buildVisibleMemberNav(
  access: ModuleGateAccess,
  enabledModules?: ChurchTenantModulesMap,
) {
  const gated = filterMemberNav(MEMBER_NAV, access);
  if (!enabledModules) return gated;
  return filterNavByTenantModules(gated, enabledModules);
}

export function buildVisibleMemberWorkNav(
  access: ModuleGateAccess,
  enabledModules?: ChurchTenantModulesMap,
) {
  const gated = filterMemberNav(MEMBER_WORK_NAV, access);
  if (!enabledModules) return gated;
  return filterNavByTenantModules(gated, enabledModules);
}

export function buildVisibleMemberCommunityNav(
  access: ModuleGateAccess,
  enabledModules?: ChurchTenantModulesMap,
) {
  const gated = filterMemberNav(MEMBER_COMMUNITY_NAV, access);
  if (!enabledModules) return gated;
  return filterNavByTenantModules(gated, enabledModules);
}
