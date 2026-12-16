import { cellMembershipLeadsListWhere } from './cell-membership-leads-list-scope.util';

describe('cellMembershipLeadsListWhere', () => {
  const churchId = 'church-1';

  it('scopes zonal leader to zone branches and unassigned branch leads', () => {
    const where = cellMembershipLeadsListWhere(churchId, {
      role: 'zonalLeader',
      leaderProvinceId: 'prov-1',
      scopedZoneOrgUnitIds: ['zone-1'],
      orgHierarchyEnabled: true,
    });
    expect(where).toMatchObject({
      churchId,
      OR: expect.arrayContaining([
        { wsfCellBranch: { is: { zoneOrgUnitId: { in: ['zone-1'] } } } },
        { wsfCellBranchId: null },
      ]),
    });
  });

  it('returns fail-closed filter for unknown hub role', () => {
    expect(
      cellMembershipLeadsListWhere(churchId, {
        role: 'zonalLeader',
        leaderProvinceId: null,
        scopedZoneOrgUnitIds: [],
        orgHierarchyEnabled: true,
      }),
    ).toEqual(expect.objectContaining({ id: { in: [] } }));
  });
});