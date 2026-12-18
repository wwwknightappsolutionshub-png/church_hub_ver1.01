import { CellOrgHierarchyService } from './cell-org-hierarchy.service';

describe('CellOrgHierarchyService createChildUnit', () => {
  const churchId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const provId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const user = { userId: 'admin-1', churchId, email: 'a@test' } as never;

  function build() {
    const prisma = {
      church: {
        findFirst: jest.fn().mockResolvedValue({
          settings: {
            ministryCellsOrgHierarchy: true,
            ministryCellsOrgLadder: {
              levels: [
                { key: 'province', label: 'Province', enabled: true },
                { key: 'district', label: 'District', enabled: true },
                { key: 'zone', label: 'Zone', enabled: true },
              ],
            },
          },
        }),
      },
      cellOrgMigration: { findFirst: jest.fn().mockResolvedValue(null) },
      cellOrgUnit: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue({
          id: provId,
          levelKey: 'PROVINCE',
          parentId: null,
          cellProvinceId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        }),
        create: jest.fn().mockResolvedValue({ id: 'dist-new' }),
      },
      cellOrgUnitAssistant: { deleteMany: jest.fn(), createMany: jest.fn() },
      user: { findFirst: jest.fn() },
      cellProvince: { updateMany: jest.fn() },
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
    const geo = { lookupPostcode: jest.fn().mockResolvedValue({ postcode: 'N1 1AA' }) };
    return {
      service: new CellOrgHierarchyService(
        prisma as never,
        access as never,
        securityAudit as never,
        geo as never,
      ),
      prisma,
      geo,
    };
  }

  it('creates a district under a province with validated reference postcode', async () => {
    const { service, prisma, geo } = build();
    prisma.cellOrgUnit.findFirst
      .mockResolvedValueOnce({
        id: provId,
        levelKey: 'PROVINCE',
        parentId: null,
        cellProvinceId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      })
      .mockResolvedValueOnce(null);

    await service.createChildUnit(user, churchId, {
      parentId: provId,
      name: 'North District',
      referencePostcode: 'N1 1AA',
    });

    expect(geo.lookupPostcode).toHaveBeenCalled();
    expect(prisma.cellOrgUnit.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          parentId: provId,
          levelKey: 'DISTRICT',
          referencePostcode: 'N1 1AA',
        }),
      }),
    );
  });
});