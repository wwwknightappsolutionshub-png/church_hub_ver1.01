import { filterOrgUnitsForViewer } from './cell-org-viewer.util';
import type { MinistryCellsResolved } from './ministry-cells-access.service';

const provByUnit = new Map<string, string | null>([
  ['z1', 'p1'],
  ['d1', 'p1'],
  ['p-org', 'p1'],
]);

const units = [
  { id: 'z1', parentId: 'd1', cellProvinceId: null },
  { id: 'd1', parentId: 'p-org', cellProvinceId: null },
  { id: 'p-org', parentId: null, cellProvinceId: 'p1' },
];

function ctx(partial: Partial<MinistryCellsResolved>): MinistryCellsResolved {
  return {
    role: 'none',
    leaderBranchId: null,
    leaderProvinceId: null,
    isDeputy: false,
    deputyRole: null,
    deputyBranchIds: [],
    deputyProvinceIds: [],
    leaderOrgUnitId: null,
    hubOrgRole: null,
    orgHierarchyEnabled: true,
    scopedZoneOrgUnitIds: [],
    ...partial,
  } as MinistryCellsResolved;
}

describe('filterOrgUnitsForViewer', () => {
  it('returns all units for WSF hub managers', () => {
    expect(
      filterOrgUnitsForViewer(ctx({ role: 'wsfAdmin' }), units, provByUnit).map((u) => u.id),
    ).toEqual(['z1', 'd1', 'p-org']);
  });

  it('scopes zonal leaders to their org unit only', () => {
    expect(
      filterOrgUnitsForViewer(
        ctx({ role: 'zonalLeader', leaderOrgUnitId: 'z1' }),
        units,
        provByUnit,
      ).map((u) => u.id),
    ).toEqual(['z1']);
  });
});