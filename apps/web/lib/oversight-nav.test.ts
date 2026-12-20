import { describe, expect, it } from 'vitest';
import {
  MINISTRY_CELLS_HAT_CELL_MINISTER,
  MINISTRY_CELLS_HAT_HUB,
  MINISTRY_CELLS_HAT_WSF_COMMAND,
} from '@church-hub/shared-types';
import {
  resolveOversightMenu,
  WORKFORCE_PAGE_COPY,
  WSF_PAGE_COPY,
  CELL_MINISTER_PAGE_COPY,
} from './oversight-nav';
import { WORKFORCE_LEADER_NAV, WSF_LEADER_NAV } from './member-nav';

const base = {
  isChurchStaff: false,
  isEstablishmentLeader: false,
  isCellBranchWorkspaceUser: false,
  workforceLeaderUnitIds: [] as string[],
  otherServiceUnitIds: [] as string[],
  unitAdminUnitIds: [] as string[],
  unitDeputyUnitIds: [] as string[],
  establishmentLeaderUnitIds: [] as string[],
};

describe('resolveOversightMenu', () => {
  it('gives Elders Team leaders the workforce menu and keeps profile and settings', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/lounge',
      workforceLeaderUnitIds: ['elders'],
      unitAdminUnitIds: ['elders'],
    });
    expect(menu.mode).toBe('workforce');
    expect(menu.leadership?.map((item) => item.label)).toEqual([
      'Overview',
      'Calendar',
      'Analytics',
      'Units Attendance Report',
      'Unit Meeting Reports',
      'Message Templates',
      'Messages',
      'Notifications',
      'Profile',
      'Settings',
    ]);
    expect(menu.leadership?.some((item) => item.label === 'Service Unit Hub')).toBe(false);
  });

  it('shows the hub only when a workforce leader also belongs to another unit', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/workforce/calendar',
      workforceLeaderUnitIds: ['elders'],
      otherServiceUnitIds: ['choir'],
      unitAdminUnitIds: ['elders'],
    });
    const labels = menu.leadership?.map((item) => item.label) ?? [];
    expect(labels).toContain('Service Unit Hub');
    expect(labels.indexOf('Service Unit Hub')).toBeLessThan(labels.indexOf('Profile'));
  });

  it('switches to the other unit menu while that unit is open', () => {
    const leading = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/service-units/choir',
      workforceLeaderUnitIds: ['elders'],
      otherServiceUnitIds: ['choir'],
      unitAdminUnitIds: ['elders', 'choir'],
    });
    expect(leading.mode).toBe('unit-leader');

    const member = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/service-units/choir',
      workforceLeaderUnitIds: ['elders'],
      otherServiceUnitIds: ['choir'],
      unitAdminUnitIds: ['elders'],
    });
    expect(member.mode).toBe('member-unit');
  });

  it('shows WSF operations nav on command centre routes', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/wsf',
      isWsfCommandCentreUser: true,
    });
    expect(menu.mode).toBe('wsf-command');
    expect(menu.leadership?.map((item) => item.label)).toContain('Command Centre');
    expect(menu.leadership?.map((item) => item.label)).toContain('All Cells');
    expect(menu.leadership?.map((item) => item.label)).toContain('Outreach');
    expect(menu.leadership?.map((item) => item.label)).toContain('Cell Calendar');
  });

  it('shows WSF operations nav on outreach for command centre users', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/outreach',
      isWsfCommandCentreUser: true,
    });
    expect(menu.mode).toBe('wsf-command');
    expect(menu.leadership?.map((item) => item.label)).toContain('Morning Prayer (CHOP)');
  });

  it('keeps church admin and pastor on their existing menu', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/workforce/calendar',
      isChurchStaff: true,
      workforceLeaderUnitIds: ['elders'],
      isCellBranchWorkspaceUser: true,
      staffSidebarMode: 'church',
    });
    expect(menu.mode).toBe('passthrough');
  });

  it('staff acting as Workforce use the workforce menu', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard',
      isChurchStaff: true,
      staffSidebarMode: 'unit',
      activeUnitId: 'wf-1',
      activeUnitName: 'Workforce',
      allActiveUnitCount: 3,
    });
    expect(menu.mode).toBe('workforce');
  });

  it('staff acting as Harvesters use the establishment menu', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard',
      isChurchStaff: true,
      staffSidebarMode: 'unit',
      activeUnitId: 'harv-1',
      activeUnitName: 'Harvesters Squad',
    });
    expect(menu.mode).toBe('establishment');
  });

  it('uses active unit instead of global workforce when another unit is selected', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/lounge',
      workforceLeaderUnitIds: ['elders'],
      unitAdminUnitIds: ['elders', 'choir'],
      otherServiceUnitIds: ['choir'],
      activeUnitId: 'choir',
    });
    expect(menu.mode).toBe('unit-leader');
  });

  it('prefers cell minister menu on cell-minister routes even when another unit is focused', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/cell-minister/roll-call',
      isCellBranchWorkspaceUser: true,
      isEstablishmentLeader: true,
      establishmentLeaderUnitIds: ['follow-up'],
      activeUnitId: 'follow-up',
    });
    expect(menu.mode).toBe('cell-minister');
  });

  it('prefers cell minister home menu over workforce when the user leads both', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/lounge',
      isCellBranchWorkspaceUser: true,
      workforceLeaderUnitIds: ['elders'],
      unitAdminUnitIds: ['elders'],
      activeUnitId: MINISTRY_CELLS_HAT_CELL_MINISTER,
    });
    expect(menu.mode).toBe('cell-minister');
  });

  it('uses org minister nav on lounge without command centre or hub hat', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/lounge',
      userRoles: ['WSF_ZONAL_MINISTER'],
    });
    expect(menu.mode).toBe('wsf-command');
    expect(menu.leadership?.map((item) => item.label)).toContain('Cell map');
    expect(menu.leadership?.map((item) => item.label)).not.toContain('Command Centre');
  });

  it('uses org minister nav when the hub hat is active on lounge', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/lounge',
      userRoles: ['WSF_ZONAL_MINISTER'],
      activeUnitId: MINISTRY_CELLS_HAT_HUB,
    });
    expect(menu.leadership?.map((item) => item.label)).toContain('Cell map');
    expect(menu.leadership?.map((item) => item.label)).toContain('Outreach');
    expect(menu.leadership?.map((item) => item.label)).not.toContain('All Cells');
    expect(menu.leadership?.map((item) => item.label)).not.toContain('Command Centre');
  });

  it('shows All Cells in org nav for district ministers', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/ministry-cells',
      userRoles: ['WSF_DISTRICT_MINISTER'],
    });
    expect(menu.leadership?.map((item) => item.label)).toContain('All Cells');
    expect(menu.leadership?.map((item) => item.label)).not.toContain('Command Centre');
  });

  it('uses command nav when WSF command hat is active', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/lounge',
      isWsfCommandCentreUser: true,
      activeUnitId: MINISTRY_CELLS_HAT_WSF_COMMAND,
    });
    expect(menu.leadership?.map((item) => item.label)).toContain('Command Centre');
  });

  it('gives WSF cell leaders their menu and keeps other unit leaders unchanged', () => {
    const wsf = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/lounge',
      isCellBranchWorkspaceUser: true,
    });
    expect(wsf.mode).toBe('cell-minister');
    expect(wsf.leadership?.map((item) => item.label).slice(0, 4)).toEqual([
      'Overview',
      'Roll Call',
      'Incidents',
      'Submit Attendance',
    ]);

    const choir = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/lounge',
      unitAdminUnitIds: ['choir'],
    });
    expect(choir.mode).toBe('passthrough');
  });

  it('uses the establishment menu on establishment routes', () => {
    const menu = resolveOversightMenu({
      ...base,
      pathname: '/dashboard/establishment',
      isEstablishmentLeader: true,
      establishmentLeaderUnitIds: ['follow-up'],
      workforceLeaderUnitIds: ['elders'],
    });
    expect(menu.mode).toBe('establishment');
  });

  it('maps every workforce and WSF menu href to a page', () => {
    for (const item of WORKFORCE_LEADER_NAV) {
      if (!item.href.startsWith('/dashboard/workforce/')) continue;
      const section = item.href.split('/').pop() as keyof typeof WORKFORCE_PAGE_COPY;
      expect(WORKFORCE_PAGE_COPY[section]?.title).toBe(item.label);
    }
    expect(WSF_PAGE_COPY.dashboard.title).toBe('Overview');
    for (const item of WSF_LEADER_NAV) {
      if (!item.href.startsWith('/dashboard/cell-minister/')) continue;
      const section = item.href.split('/').pop() as keyof typeof CELL_MINISTER_PAGE_COPY;
      expect(CELL_MINISTER_PAGE_COPY[section]?.title).toBe(item.label);
    }
  });
});
