import { cellBranchScopeWhere } from './cell-branch-scope.util';

describe('cellBranchScopeWhere', () => {
  const churchId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  it('denies-all when cell leader has no branch ids', () => {
    expect(
      cellBranchScopeWhere(churchId, 'cellLeader', null, null, [], []),
    ).toEqual({ churchId, id: { in: [] } });
  });

  it('denies-all when provincial leader has no province ids', () => {
    expect(
      cellBranchScopeWhere(churchId, 'provincialLeader', null, null, [], []),
    ).toEqual({ churchId, provinceId: { in: [] } });
  });

  it('allows whole church for admin role', () => {
    expect(
      cellBranchScopeWhere(churchId, 'admin', null, null, [], []),
    ).toEqual({ churchId });
  });
});