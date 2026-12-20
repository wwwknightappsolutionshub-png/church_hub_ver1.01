import {
  BarChart3,
  CalendarDays,
  ClipboardList,
  FileText,
  HandHeart,
  Layers,
  LayoutDashboard,
  Mail,
  MapPin,
  Megaphone,
  Network,
  Settings,
  UserCircle,
  UserPlus,
  Users,
} from 'lucide-react';
import type { MinistryCellsTab } from '@/components/ministry-cells/types';
import type { DashboardNavItem } from '@/lib/member-nav';

const CELLS_BASE = '/dashboard/ministry-cells';

export function ministryCellsHref(tab: MinistryCellsTab): string {
  return `${CELLS_BASE}?tab=${tab}`;
}

/** Command Centre tool cards + sidebar (shared hrefs). */
export const WSF_COMMAND_TOOL_CARDS = [
  {
    href: ministryCellsHref('branches'),
    title: 'All Cells',
    description: 'Cell directory, ministers, and cell setup.',
    icon: Network,
    tone: 'bg-teal-50 text-teal-900 ring-teal-200',
  },
  {
    href: ministryCellsHref('map'),
    title: 'Cell map',
    description: 'Mapped cells and geographic coverage.',
    icon: MapPin,
    tone: 'bg-sky-50 text-sky-900 ring-sky-200',
  },
  {
    href: ministryCellsHref('analytics'),
    title: 'Analytics',
    description: 'Attendance trends, exports, and insights.',
    icon: BarChart3,
    tone: 'bg-violet-50 text-violet-900 ring-violet-200',
  },
  {
    href: ministryCellsHref('org'),
    title: 'Org structure',
    description: 'Provinces, districts, zones, and leaders.',
    icon: Layers,
    tone: 'bg-amber-50 text-amber-900 ring-amber-200',
  },
  {
    href: ministryCellsHref('leads'),
    title: 'Leads & rollups',
    description: 'Membership leads, org rollups, and report packages.',
    icon: Users,
    tone: 'bg-rose-50 text-rose-900 ring-rose-200',
  },
  {
    href: '/dashboard/ministry-cells/ministers',
    title: 'Cell ministers',
    description: 'Provision and manage cell minister accounts.',
    icon: Mail,
    tone: 'bg-indigo-50 text-indigo-900 ring-indigo-200',
  },
  {
    href: ministryCellsHref('reports'),
    title: 'Reports',
    description: 'Report packages and provincial submissions.',
    icon: FileText,
    tone: 'bg-emerald-50 text-emerald-900 ring-emerald-200',
  },
] as const;

export type WsfNavItem = DashboardNavItem & {
  /** Highlight when Ministry/Cells `tab` query matches. */
  ministryCellsTab?: MinistryCellsTab;
};

export const WSF_CELL_CALENDAR_HREF = '/dashboard/wsf/calendar';

export function buildWsfOperationsNav(): WsfNavItem[] {
  return [
    { href: '/dashboard/wsf', label: 'Command Centre', icon: LayoutDashboard, exact: true },
    {
      href: ministryCellsHref('branches'),
      label: 'All Cells',
      icon: Network,
      ministryCellsTab: 'branches',
    },
    { href: ministryCellsHref('map'), label: 'Cell map', icon: MapPin, ministryCellsTab: 'map' },
    {
      href: ministryCellsHref('analytics'),
      label: 'Analytics',
      icon: BarChart3,
      ministryCellsTab: 'analytics',
    },
    {
      href: ministryCellsHref('analytics'),
      label: 'Attendance Report',
      icon: ClipboardList,
      ministryCellsTab: 'analytics',
    },
    {
      href: ministryCellsHref('org'),
      label: 'Org structure',
      icon: Layers,
      ministryCellsTab: 'org',
    },
    {
      href: ministryCellsHref('leads'),
      label: 'Leads & rollups',
      icon: Users,
      ministryCellsTab: 'leads',
    },
    {
      href: ministryCellsHref('reports'),
      label: 'Reports',
      icon: FileText,
      ministryCellsTab: 'reports',
    },
    { href: '/dashboard/ministry-cells/ministers', label: 'Cell Ministers', icon: UserPlus },
    { href: '/dashboard/outreach', label: 'Outreach', icon: Megaphone },
    {
      href: '/dashboard/chop-attendance',
      label: 'Morning Prayer (CHOP)',
      icon: HandHeart,
      gate: 'chopAttendance',
    },
    {
      href: WSF_CELL_CALENDAR_HREF,
      label: 'Cell Calendar',
      icon: CalendarDays,
      exact: true,
    },
    { href: '/dashboard/profile', label: 'Profile', icon: UserCircle },
    { href: '/dashboard/settings', label: 'Settings', icon: Settings },
  ];
}

/** Zonal org minister without district/provincial JWT — no All Cells sidebar entry. */
export function isZonalOnlyOrgMinister(userRoles: string[]): boolean {
  const set = new Set(userRoles);
  if (!set.has('WSF_ZONAL_MINISTER')) return false;
  return (
    !set.has('WSF_DISTRICT_MINISTER') &&
    !set.has('WSF_PROVINCIAL_MINISTER') &&
    !set.has('PROVINCIAL_LEADER')
  );
}

/** District / zonal / provincial org ministers — WSF ops subset (no Command Centre). */
export function buildOrgMinisterOperationsNav(userRoles: string[]): WsfNavItem[] {
  const zonalOnly = isZonalOnlyOrgMinister(userRoles);
  return buildWsfOperationsNav().filter((item) => {
    if (item.href === '/dashboard/wsf') return false;
    if (item.href === '/dashboard/ministry-cells/ministers') return false;
    if (item.ministryCellsTab === 'org' || item.ministryCellsTab === 'leads') return false;
    if (zonalOnly && item.ministryCellsTab === 'branches') return false;
    return true;
  });
}

/** Org ministers keep sidebar on outreach/CHOP/calendar/ministry-cells (not Command Centre). */
export function isOrgMinisterNavPath(pathname: string): boolean {
  if (pathname === '/dashboard/wsf' || pathname.startsWith('/dashboard/wsf/')) {
    return pathname === '/dashboard/wsf/calendar' || pathname.startsWith('/dashboard/wsf/calendar/');
  }
  if (pathname === '/dashboard/ministry-cells' || pathname.startsWith('/dashboard/ministry-cells/')) {
    if (pathname.startsWith('/dashboard/ministry-cells/ministers')) return false;
    return true;
  }
  if (pathname === '/dashboard/outreach' || pathname.startsWith('/dashboard/outreach/')) return true;
  if (pathname === '/dashboard/chop-attendance' || pathname.startsWith('/dashboard/chop-attendance/')) {
    return true;
  }
  return false;
}

/** Paths where WSF Secretary / Lead Pastor keep the WSF operations sidebar. */
export function isWsfOperationsNavPath(pathname: string): boolean {
  if (pathname === '/dashboard/wsf' || pathname.startsWith('/dashboard/wsf/')) return true;
  if (pathname === '/dashboard/ministry-cells' || pathname.startsWith('/dashboard/ministry-cells/')) {
    return true;
  }
  if (pathname === '/dashboard/outreach' || pathname.startsWith('/dashboard/outreach/')) return true;
  if (pathname === '/dashboard/chop-attendance' || pathname.startsWith('/dashboard/chop-attendance/')) {
    return true;
  }
  return false;
}

export function resolveMinistryCellsTabFromSearch(
  tabParam: string | null | undefined,
): MinistryCellsTab {
  const tab = tabParam?.trim() ?? '';
  const allowed: MinistryCellsTab[] = [
    'branches',
    'map',
    'analytics',
    'rollups',
    'reports',
    'province',
    'leads',
    'org',
  ];
  if (allowed.includes(tab as MinistryCellsTab)) return tab as MinistryCellsTab;
  return 'branches';
}

export function isWsfNavItemActive(
  item: WsfNavItem,
  pathname: string,
  tabParam: string | null | undefined,
): boolean {
  if (item.ministryCellsTab) {
    const onCells =
      pathname === '/dashboard/ministry-cells' || pathname.startsWith('/dashboard/ministry-cells/');
    if (!onCells || pathname.startsWith('/dashboard/ministry-cells/ministers')) return false;
    if (pathname !== '/dashboard/ministry-cells') return false;
    return resolveMinistryCellsTabFromSearch(tabParam) === item.ministryCellsTab;
  }
  const { href, exact } = item;
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}