import { Layers } from 'lucide-react';
import {
  isMinistryCellsHatId,
  MINISTRY_CELLS_HAT_CELL_MINISTER,
  MINISTRY_CELLS_HAT_HUB,
  MINISTRY_CELLS_HAT_WSF_COMMAND,
  WSF_ORG_MINISTER_ROLE_NAMES,
} from '@church-hub/shared-types';
import {
  WORKFORCE_LEADER_NAV,
  CELL_MINISTER_NAV,
  WSF_OPERATIONS_NAV,
  type DashboardNavItem,
} from '@/lib/member-nav';
import { isWorkforceOversightUnitName, menuModeForUnitName } from '@/lib/unit-menu-profile';
import {
  buildOrgMinisterOperationsNav,
  isOrgMinisterNavPath,
  isWsfOperationsNavPath,
} from '@/lib/wsf-operations-nav';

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

export const CELL_MINISTER_PAGE_COPY = {
  overview: {
    title: 'Overview',
    description:
      'Last attendance, pending Saturday report, members, attendance, incidence, teaching, and new members.',
  },
  'roll-call': {
    title: 'Roll Call',
    description: 'Per-member Saturday check-in and attendance rate.',
  },
  incidents: {
    title: 'Incidents',
    description: 'Report incidences affecting your cell.',
  },
  attendance: {
    title: 'Submit Attendance',
    description: 'Saturday headcount report for your cell.',
  },
  performance: {
    title: 'Performance',
    description: 'Roll-call attendance rates for each member.',
  },
  connect: {
    title: 'Connect',
    description:
      'A private thread with a church admin, pastor, provincial leader, or assigned workforce leader.',
  },
  members: {
    title: 'Members',
    description: 'Add existing congregants or register new members in your cell.',
  },
  calendar: {
    title: 'Calendar',
    description: 'Church-wide events and birthdays of members in this cell.',
  },
  teaching: {
    title: 'Teaching',
    description: 'Upload and view teaching outlines for your cell.',
  },
  reminders: {
    title: 'Reminders',
    description: 'Absence flags and poke members who missed consecutive Saturdays.',
  },
  invite: {
    title: 'Invite',
    description: 'One saved reminder sent to every member of this cell.',
  },
} as const;

/** @deprecated */
export const WSF_PAGE_COPY = {
  dashboard: CELL_MINISTER_PAGE_COPY.overview,
  connect: CELL_MINISTER_PAGE_COPY.connect,
  calendar: CELL_MINISTER_PAGE_COPY.calendar,
  invite: CELL_MINISTER_PAGE_COPY.invite,
} as const;

export type WorkforceSection = keyof typeof WORKFORCE_PAGE_COPY;
export type CellMinisterSection = keyof typeof CELL_MINISTER_PAGE_COPY;
export type WsfSection = 'dashboard' | 'connect' | 'calendar' | 'invite';

export type OversightMenuMode =
  | 'workforce'
  | 'wsf'
  | 'wsf-command'
  | 'cell-minister'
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
  isWsfCommandCentreUser?: boolean;
  workforceLeaderUnitIds: string[];
  otherServiceUnitIds: string[];
  unitAdminUnitIds: string[];
  unitDeputyUnitIds: string[];
  establishmentLeaderUnitIds: string[];
  /** When set (volunteer or staff acting as), drives sidebar for that unit instead of global workforce menu. */
  activeUnitId?: string | null;
  activeUnitName?: string | null;
  staffSidebarMode?: 'church' | 'unit';
  allActiveUnitCount?: number;
  userRoles?: string[];
}): { mode: OversightMenuMode; leadership: DashboardNavItem[] | null } {
  const staffChurchHome =
    input.isChurchStaff && (input.staffSidebarMode ?? 'church') === 'church';
  if (staffChurchHome) return { mode: 'passthrough', leadership: null };

  const staffActingAsUnit =
    input.isChurchStaff &&
    (input.staffSidebarMode ?? 'church') === 'unit' &&
    input.activeUnitId &&
    input.activeUnitName;
  if (staffActingAsUnit) {
    const actAs = menuModeForUnitName(input.activeUnitName!);
    const showHub = input.allActiveUnitCount ? input.allActiveUnitCount > 1 : true;
    if (actAs === 'workforce') {
      return { mode: 'workforce', leadership: withHub(WORKFORCE_LEADER_NAV, showHub) };
    }
    if (actAs === 'establishment') {
      return { mode: 'establishment', leadership: null };
    }
    return { mode: 'unit-leader', leadership: null };
  }

  const onWsf =
    input.pathname === '/dashboard/wsf' || input.pathname.startsWith('/dashboard/wsf/');
  const isWsfOps = input.isWsfCommandCentreUser === true;
  const onCellMinister =
    input.pathname === '/dashboard/cell-minister' ||
    input.pathname.startsWith('/dashboard/cell-minister/');
  const onCells = input.pathname.startsWith('/dashboard/ministry-cells');
  const onWorkforce = input.pathname.startsWith('/dashboard/workforce');

  const pathUnitId = serviceUnitIdFromPath(input.pathname);
  const focusUnitId = pathUnitId ?? input.activeUnitId ?? null;
  const workforceIds = new Set(input.workforceLeaderUnitIds);
  const leadIds = new Set([...input.unitAdminUnitIds, ...input.unitDeputyUnitIds]);
  const showHub = input.otherServiceUnitIds.length > 0;
  const activeHat = isMinistryCellsHatId(input.activeUnitId) ? input.activeUnitId : null;
  const roles = input.userRoles ?? [];
  const isOrgMinister =
    WSF_ORG_MINISTER_ROLE_NAMES.some((r) => roles.includes(r)) || roles.includes('PROVINCIAL_LEADER');

  if (activeHat === MINISTRY_CELLS_HAT_WSF_COMMAND) {
    return { mode: 'wsf-command', leadership: withHub(WSF_OPERATIONS_NAV, showHub) };
  }
  if (activeHat === MINISTRY_CELLS_HAT_HUB) {
    return {
      mode: 'wsf-command',
      leadership: withHub(buildOrgMinisterOperationsNav(roles), showHub),
    };
  }
  if (activeHat === MINISTRY_CELLS_HAT_CELL_MINISTER) {
    return { mode: 'cell-minister', leadership: withHub(CELL_MINISTER_NAV, showHub) };
  }

  if (isWsfOps && (onWsf || onCells || isWsfOperationsNavPath(input.pathname))) {
    return { mode: 'wsf-command', leadership: withHub(WSF_OPERATIONS_NAV, showHub) };
  }

  if (isOrgMinister && !isWsfOps && (onCells || isOrgMinisterNavPath(input.pathname))) {
    return {
      mode: 'wsf-command',
      leadership: withHub(buildOrgMinisterOperationsNav(roles), showHub),
    };
  }

  if (
    input.isCellBranchWorkspaceUser &&
    (onCellMinister || (onWsf && !isWsfOps))
  ) {
    return { mode: 'cell-minister', leadership: withHub(CELL_MINISTER_NAV, showHub) };
  }
  if (onCells && input.isCellBranchWorkspaceUser) {
    return { mode: 'cell-minister', leadership: withHub(CELL_MINISTER_NAV, showHub) };
  }

  if (focusUnitId && !workforceIds.has(focusUnitId)) {
    if (
      input.isEstablishmentLeader &&
      input.establishmentLeaderUnitIds.includes(focusUnitId)
    ) {
      return { mode: 'establishment', leadership: null };
    }
    if (leadIds.has(focusUnitId)) return { mode: 'unit-leader', leadership: null };
    if (input.otherServiceUnitIds.includes(focusUnitId)) return { mode: 'member-unit', leadership: null };
  }

  if (
    input.isEstablishmentLeader &&
    input.pathname.startsWith('/dashboard/establishment')
  ) {
    return { mode: 'establishment', leadership: null };
  }
  if (onWorkforce && input.workforceLeaderUnitIds.length > 0) {
    return { mode: 'workforce', leadership: withHub(WORKFORCE_LEADER_NAV, showHub) };
  }
  const focusIsWorkforce =
    focusUnitId &&
    (workforceIds.has(focusUnitId) ||
      (input.activeUnitName && isWorkforceOversightUnitName(input.activeUnitName)));
  if (
    focusIsWorkforce &&
    !onWsf &&
    !onCellMinister &&
    !onCells &&
    activeHat !== MINISTRY_CELLS_HAT_CELL_MINISTER
  ) {
    return { mode: 'workforce', leadership: withHub(WORKFORCE_LEADER_NAV, showHub) };
  }
  if (
    input.workforceLeaderUnitIds.length > 0 &&
    !focusUnitId &&
    !onWsf &&
    !onCellMinister &&
    !onCells &&
    !input.isCellBranchWorkspaceUser
  ) {
    return { mode: 'workforce', leadership: withHub(WORKFORCE_LEADER_NAV, showHub) };
  }
  if (input.isCellBranchWorkspaceUser) {
    return { mode: 'cell-minister', leadership: withHub(CELL_MINISTER_NAV, showHub) };
  }
  if (isOrgMinister && !isWsfOps) {
    return {
      mode: 'wsf-command',
      leadership: withHub(buildOrgMinisterOperationsNav(roles), showHub),
    };
  }
  return { mode: 'passthrough', leadership: null };
}

export function workforceSectionAllowed(
  isChurchStaff: boolean,
  workforceLeaderUnitIds: string[],
  staffActingAsWorkforce = false,
): boolean {
  if (staffActingAsWorkforce) return true;
  return !isChurchStaff && workforceLeaderUnitIds.length > 0;
}

export function wsfSectionAllowed(
  isChurchStaff: boolean,
  isCellBranchWorkspaceUser: boolean,
): boolean {
  return !isChurchStaff && isCellBranchWorkspaceUser;
}
