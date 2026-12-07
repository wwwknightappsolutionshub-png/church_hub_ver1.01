import { Layers } from 'lucide-react';
import {
  WORKFORCE_LEADER_NAV,
  WSF_LEADER_NAV,
  type DashboardNavItem,
} from '@/lib/member-nav';

const HUB_ITEM: DashboardNavItem = {
  href: '/dashboard/service-units',
  label: 'Service Unit Hub',
  icon: Layers,
};

export const WORKFORCE_PAGE_COPY = {
  overview: {
    title: 'Overview',
    description: 'Membership growth, gender, age bands, and the monthly meeting calendar.',
  },
  calendar: {
    title: 'Calendar',
    description: 'Unit meetings, member birthdays, and special events.',
  },
  analytics: {
    title: 'Analytics',
    description:
      'Charts, filters, and insights for assigned units: Sunday attendance, meeting reports, unit growth, and pipeline stages.',
  },
  attendance: {
    title: 'Units Attendance Report',
    description: 'Charts and filters for Sunday roll call on your assigned units, with CSV export.',
  },
  'meeting-reports': {
    title: 'Unit Meeting Reports',
    description: 'Weekly unit reports with trends, filters, and export for your assigned units.',
  },
  'message-templates': {
    title: 'Message Templates',
    description: 'Global message templates for email, WhatsApp, and in-app messages.',
  },
  messages: {
    title: 'Messages',
    description: 'A private thread with a unit admin, church admin, or pastor.',
  },
  notifications: {
    title: 'Notifications',
    description: 'Alerts for messages, attendance, meeting reports, and calendar changes.',
  },
} as const;

export const WSF_PAGE_COPY = {
  dashboard: {
    title: 'Dashboard',
    description:
      'Last attendance, pending Saturday report, members, attendance, incidence, teaching, and new members.',
  },
  connect: {
    title: 'Connect',
    description:
      'A private thread with a church admin, pastor, provincial leader, or assigned workforce leader.',
  },
  calendar: {
    title: 'Calendar',
    description: 'Church-wide events and birthdays of members in this WSF cell.',
  },
  invite: {
    title: 'Invite',
    description: 'One saved reminder sent to every member of this WSF cell.',
  },
} as const;

export type WorkforceSection = keyof typeof WORKFORCE_PAGE_COPY;
export type WsfSection = keyof typeof WSF_PAGE_COPY;

export type OversightMenuMode =
  | 'workforce'
  | 'wsf'
  | 'establishment'
  | 'unit-leader'
  | 'member-unit'
  | 'passthrough';

export function serviceUnitIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/dashboard\/service-units\/([^/]+)/);
  return match?.[1] ?? null;
}

function withHub(items: DashboardNavItem[], showHub: boolean): DashboardNavItem[] {
  if (!showHub || items.some((item) => item.href === HUB_ITEM.href)) return items;
  const hub: DashboardNavItem = { ...HUB_ITEM };
  const profileAt = items.findIndex((item) => item.href === '/dashboard/profile');
  const next = [...items];
  next.splice(profileAt === -1 ? next.length : profileAt, 0, hub);
  return next;
}

export function resolveOversightMenu(input: {
  pathname: string;
  isChurchStaff: boolean;
  isEstablishmentLeader: boolean;
  isCellBranchWorkspaceUser: boolean;
  workforceLeaderUnitIds: string[];
  otherServiceUnitIds: string[];
  unitAdminUnitIds: string[];
  unitDeputyUnitIds: string[];
  establishmentLeaderUnitIds: string[];
}): { mode: OversightMenuMode; leadership: DashboardNavItem[] | null } {
  if (input.isChurchStaff) return { mode: 'passthrough', leadership: null };

  const unitId = serviceUnitIdFromPath(input.pathname);
  const workforceIds = new Set(input.workforceLeaderUnitIds);
  const leadIds = new Set([...input.unitAdminUnitIds, ...input.unitDeputyUnitIds]);
  const showHub = input.otherServiceUnitIds.length > 0;

  if (unitId && !workforceIds.has(unitId)) {
    if (
      input.isEstablishmentLeader &&
      input.establishmentLeaderUnitIds.includes(unitId)
    ) {
      return { mode: 'establishment', leadership: null };
    }
    if (leadIds.has(unitId)) return { mode: 'unit-leader', leadership: null };
    if (input.otherServiceUnitIds.includes(unitId)) return { mode: 'member-unit', leadership: null };
  }

  if (
    input.isEstablishmentLeader &&
    input.pathname.startsWith('/dashboard/establishment')
  ) {
    return { mode: 'establishment', leadership: null };
  }

  const onWsf =
    input.pathname === '/dashboard/wsf' || input.pathname.startsWith('/dashboard/wsf/');
  const onCells = input.pathname.startsWith('/dashboard/ministry-cells');
  const onWorkforce = input.pathname.startsWith('/dashboard/workforce');

  if ((onWsf || onCells) && input.isCellBranchWorkspaceUser) {
    return { mode: 'wsf', leadership: withHub(WSF_LEADER_NAV, showHub) };
  }
  if (onWorkforce && input.workforceLeaderUnitIds.length > 0) {
    return { mode: 'workforce', leadership: withHub(WORKFORCE_LEADER_NAV, showHub) };
  }
  if (input.workforceLeaderUnitIds.length > 0 && !onWsf && !onCells) {
    return { mode: 'workforce', leadership: withHub(WORKFORCE_LEADER_NAV, showHub) };
  }
  if (input.isCellBranchWorkspaceUser) {
    return { mode: 'wsf', leadership: withHub(WSF_LEADER_NAV, showHub) };
  }
  return { mode: 'passthrough', leadership: null };
}

export function workforceSectionAllowed(
  isChurchStaff: boolean,
  workforceLeaderUnitIds: string[],
): boolean {
  return !isChurchStaff && workforceLeaderUnitIds.length > 0;
}

export function wsfSectionAllowed(
  isChurchStaff: boolean,
  isCellBranchWorkspaceUser: boolean,
): boolean {
  return !isChurchStaff && isCellBranchWorkspaceUser;
}
