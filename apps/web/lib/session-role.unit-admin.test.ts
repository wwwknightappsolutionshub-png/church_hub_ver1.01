import { describe, expect, it } from 'vitest';
import { memberHomePath, postLoginPath, unitAdminHomePath } from './session-role';

describe('unit admin login routing', () => {
  it('lands a single-unit admin on their unit detail', () => {
    expect(unitAdminHomePath(['unit-1'])).toBe('/dashboard/service-units/unit-1');
  });

  it('lands multi-unit admins on the first unit they administer', () => {
    expect(unitAdminHomePath(['a', 'b'])).toBe('/dashboard/service-units/a');
  });

  it('postLoginPath prefers unit home for member bucket with unitAdminUnitIds', () => {
    expect(postLoginPath('member', { unitAdminUnitIds: ['harvesters'] })).toBe(
      '/dashboard/service-units/harvesters',
    );
  });

  it('postLoginPath keeps lounge for ordinary members', () => {
    expect(postLoginPath('member')).toBe('/dashboard/lounge');
    expect(postLoginPath('member', { unitAdminUnitIds: [] })).toBe('/dashboard/lounge');
  });

  it('lands Establishment workers on the worker pipeline home', () => {
    expect(
      postLoginPath('member', {
        canAccessFollowUp: true,
        establishmentMode: 'worker',
      }),
    ).toBe('/dashboard/establishment');
    expect(
      memberHomePath({
        canAccessFollowUp: true,
        establishmentMode: 'worker',
      }),
    ).toBe('/dashboard/establishment');
  });

  it('prefers Establishment home for volunteer establishment unit leaders', () => {
    expect(
      memberHomePath({
        establishmentLeaderUnitIds: ['follow-up-unit'],
        unitAdminUnitIds: ['follow-up-unit'],
        establishmentMode: 'manager',
      }),
    ).toBe('/dashboard/establishment');
  });

  it('prefers unit admin home when not an establishment manager unit', () => {
    expect(
      memberHomePath({
        unitAdminUnitIds: ['choir-unit'],
        canAccessFollowUp: true,
        establishmentMode: 'manager',
      }),
    ).toBe('/dashboard/service-units/choir-unit');
  });

  it('does not override admin/pastor dashboard home', () => {
    expect(postLoginPath('church_admin', { unitAdminUnitIds: ['x'] })).toBe('/dashboard');
  });

  it('lands cell minister / assistant / secretary on the WSF dashboard', () => {
    expect(
      postLoginPath('member', { isWsfCommandCentreUser: true }),
    ).toBe('/dashboard/wsf');
    expect(
      postLoginPath('member', { isCellBranchWorkspaceUser: true }),
    ).toBe('/dashboard/cell-minister');
    expect(
      postLoginPath('member', {
        isWsfCommandCentreUser: true,
        isCellBranchWorkspaceUser: true,
      }),
    ).toBe('/dashboard/wsf');
    expect(
      memberHomePath({
        isCellBranchWorkspaceUser: true,
        unitAdminUnitIds: ['harvesters'],
      }),
    ).toBe('/dashboard/cell-minister');
    expect(
      memberHomePath({
        userRoles: ['WSF_ZONAL_MINISTER', 'CELL_MINISTER'],
        isCellBranchWorkspaceUser: true,
        canAccessMinistryCells: true,
      }),
    ).toBe('/dashboard/ministry-cells');
  });

  it('lands an Elders Team leader on the workforce overview', () => {
    expect(
      memberHomePath({
        workforceLeaderUnitIds: ['elders'],
      }),
    ).toBe('/dashboard/workforce/overview');
  });

  it('prefers the cell minister workspace when a user is also an Elders Team leader', () => {
    expect(
      memberHomePath({
        workforceLeaderUnitIds: ['elders'],
        isCellBranchWorkspaceUser: true,
      }),
    ).toBe('/dashboard/cell-minister');
  });

  it('lands a deputy-only assistant on their unit detail', () => {
    expect(unitAdminHomePath([], ['unit-media'])).toBe('/dashboard/service-units/unit-media');
    expect(
      postLoginPath('member', { unitAdminUnitIds: [], unitDeputyUnitIds: ['unit-media'] }),
    ).toBe('/dashboard/service-units/unit-media');
  });

  it('opens the unit-admin unit when the person is also a deputy elsewhere', () => {
    expect(unitAdminHomePath(['a'], ['b'])).toBe('/dashboard/service-units/a');
    expect(
      postLoginPath('member', {
        unitAdminUnitIds: ['a'],
        unitDeputyUnitIds: ['b'],
      }),
    ).toBe('/dashboard/service-units/a');
  });
});
