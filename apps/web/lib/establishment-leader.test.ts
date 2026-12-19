import { describe, expect, it } from 'vitest';
import { isEstablishmentVolunteerManager } from '@/lib/establishment-leader';
import { ESTABLISHMENT_ACCESS_NONE, type EstablishmentAccess } from '@/lib/establishment-access';

const managerAccess: EstablishmentAccess = {
  mode: 'manager',
  canCreate: true,
  canAssign: true,
  canMutate: true,
  canViewUnassigned: true,
  canArchive: true,
  canRequestArchive: false,
  canAssignWsf: true,
  wsfBranchIds: [],
};

describe('isEstablishmentVolunteerManager', () => {
  it('true for volunteer manager on Follow-up/Harvesters unit', () => {
    expect(
      isEstablishmentVolunteerManager(managerAccess, false, ['unit-follow-up']),
    ).toBe(true);
  });

  it('false for church staff even when manager', () => {
    expect(isEstablishmentVolunteerManager(managerAccess, true, ['u1'])).toBe(false);
  });

  it('false without establishment leader units', () => {
    expect(isEstablishmentVolunteerManager(managerAccess, false, [])).toBe(false);
  });

  it('false for workers', () => {
    expect(
      isEstablishmentVolunteerManager({ ...managerAccess, mode: 'worker', canArchive: false }, false, [
        'u1',
      ]),
    ).toBe(false);
  });

  it('false for none access', () => {
    expect(isEstablishmentVolunteerManager(ESTABLISHMENT_ACCESS_NONE, false, ['u1'])).toBe(false);
  });
});