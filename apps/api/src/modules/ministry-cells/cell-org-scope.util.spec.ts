import { cellBranchScopeForOrgZones } from './cell-org-scope.util';
import { cellBranchScopeWhere } from './cell-branch-scope.util';

describe('cell org branch scope', () => {
  const churchId = 'c1';

  it('scopes zonal leader to zone org unit ids', () => {
    expect(
      cellBranchScopeWhere(churchId, 'zonalLeader', null, null, [], [], ['z1', 'z2']),
    ).toEqual({ churchId, zoneOrgUnitId: { in: ['z1', 'z2'] } });
  });

  it('single zone uses equality', () => {
    expect(cellBranchScopeForOrgZones(churchId, ['z1'])).toEqual({
      churchId,
      zoneOrgUnitId: 'z1',
    });
  });
});