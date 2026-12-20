import { CellOrgHierarchyService } from './cell-org-hierarchy.service';

jest.mock('./cell-org-minister-role.util', () => ({
  syncWsfOrgMinisterRolesForUser: jest.fn().mockResolvedValue(undefined),
  wsfOrgRoleForLevel: jest.fn(),
}));

jest.mock('./cell-minister-role.util', () => ({
  resolveChurchLeaderUserId: jest.fn(),
  revokeRefreshTokensForUser: jest.fn().mockResolvedValue(undefined),
}));

describe('CellOrgHierarchyService deleteOrgUnit province', () => {
  const churchId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const provUnitId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const districtId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const cellProvinceId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const user = { userId: 'admin-1', churchId, email: 'a@test' } as never;

  function build() {
    const prisma = {
      church: {
        findFirst: jest.fn().mockResolvedValue({
          settings: { ministryCellsOrgHierarchy: true },
        }),
      },
      cellOrgMigration: { findFirst: jest.fn().mockResolvedValue(null) },
      cellOrgUnit: {
        findFirst: jest.fn().mockResolvedValue({
          id: provUnitId,
          churchId,
          levelKey: 'PROVINCE',
        }),
        findMany: jest.fn(),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      cellOrgUnitAssistant: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      cellBranch: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      cellProvince: {
        findFirst: jest.fn().mockResolvedValue({ leaderUserId: 'leader-1' }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const access = {
      assertCanAccess: jest.fn().mockResolvedValue({
        role: 'admin',
        leaderProvinceId: null,
        leaderOrgUnitId: null,
        scopedZoneOrgUnitIds: [],
        orgHierarchyEnabled: true,
        isDeputy: false,
        isOrgAssistant: false,
      }),
      assertLeadership: jest.fn().mockResolvedValue({ role: 'admin' }),
      assertModuleEnabled: jest.fn(),
      resolveRole: jest.fn(),
    };
    const securityAudit = { append: jest.fn() };
    const geo = { lookupPostcode: jest.fn() };
    const service = new CellOrgHierarchyService(
      prisma as never,
      access as never,
      securityAudit as never,
      geo as never,
    );
    jest.spyOn(service, 'getTree').mockResolvedValue({ units: [], ladder: { levels: [] } } as never);
    return { service, prisma, securityAudit };
  }

  it('deletes province org subtree and linked CellProvince record', async () => {
    const { service, prisma, securityAudit } = build();
    prisma.cellOrgUnit.findMany.mockResolvedValue([
      {
        id: provUnitId,
        parentId: null,
        levelKey: 'PROVINCE',
        leaderUserId: null,
        cellProvinceId,
      },
      {
        id: districtId,
        parentId: provUnitId,
        levelKey: 'DISTRICT',
        leaderUserId: null,
        cellProvinceId: null,
      },
    ]);

    await service.deleteOrgUnit(user, churchId, provUnitId);

    expect(prisma.cellOrgUnit.deleteMany).toHaveBeenCalledTimes(2);
    expect(prisma.cellProvince.deleteMany).toHaveBeenCalledWith({
      where: { id: cellProvinceId, churchId },
    });
    expect(securityAudit.append).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CELL_ORG_UNIT_DELETED',
        targetId: provUnitId,
      }),
    );
  });
});