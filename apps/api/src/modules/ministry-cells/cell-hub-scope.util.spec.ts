import {
  cellBranchWhereForContext,
  hubScopeRole,
  isMinistryCellsHubLeader,
} from './cell-hub-scope.util';
import type { MinistryCellsResolved } from './ministry-cells-access.service';

const base = (): MinistryCellsResolved => ({
  role: 'cellLeader',
  leaderBranchId: 'branch-1',
  leaderProvinceId: 'prov-1',
  leaderOrgUnitId: 'zone-1',
  hubOrgRole: 'zonalLeader',
  scopedZoneOrgUnitIds: ['zone-1'],
  orgHierarchyEnabled: true,
  isDeputy: false,
  isOrgAssistant: false,
  deputyRole: null,
  deputyBranchIds: [],
  deputyProvinceIds: [],
});

describe('cell-hub-scope.util', () => {
  it('uses hubOrgRole for branch scope when cell minister also leads a zone', () => {
    const ctx = base();
    expect(hubScopeRole(ctx)).toBe('zonalLeader');
    expect(isMinistryCellsHubLeader(ctx)).toBe(true);
    const where = cellBranchWhereForContext('church-1', ctx);
    expect(where).toEqual({ churchId: 'church-1', zoneOrgUnitId: 'zone-1' });
  });

  it('keeps single-branch scope for cellLeader without org seat', () => {
    const ctx = { ...base(), hubOrgRole: null, scopedZoneOrgUnitIds: [] };
    expect(hubScopeRole(ctx)).toBe('cellLeader');
    expect(isMinistryCellsHubLeader(ctx)).toBe(false);
    const where = cellBranchWhereForContext('church-1', ctx);
    expect(where).toEqual({ churchId: 'church-1', id: 'branch-1' });
  });
});