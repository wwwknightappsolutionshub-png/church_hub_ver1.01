import { CellReportPackagesService } from './cell-report-packages.service';

describe('CellReportPackagesService IDOR', () => {
  const churchA = '11111111-1111-4111-8111-111111111111';
  const churchB = '22222222-2222-4222-8222-222222222222';
  const userB = { userId: 'user-b', churchId: churchB, roles: ['ADMIN'] as string[] };

  function build() {
    const prisma = {
      church: {
        findFirst: jest.fn().mockResolvedValue({
          settings: { ministryCellsOrgHierarchy: true },
        }),
      },
      cellOrgUnit: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
      cellReportPackage: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
      },
      notification: { create: jest.fn() },
    };
    const access = {
      assertCanAccess: jest.fn().mockResolvedValue({
        role: 'admin',
        leaderOrgUnitId: null,
        hubOrgRole: null,
        scopedZoneOrgUnitIds: [],
        orgHierarchyEnabled: true,
        isDeputy: false,
        isOrgAssistant: false,
        leaderProvinceId: null,
        leaderBranchId: null,
        deputyBranchIds: [],
        deputyProvinceIds: [],
      }),
      assertModuleEnabled: jest.fn(),
    };
    const securityAudit = { append: jest.fn() };
    const email = { send: jest.fn() };
    return {
      service: new CellReportPackagesService(
        prisma as never,
        access as never,
        securityAudit as never,
        email as never,
      ),
      access,
      prisma,
    };
  }

  it('returns empty list for cell leader workspace', async () => {
    const { service, access } = build();
    access.assertCanAccess.mockResolvedValue({
      role: 'cellLeader',
      hubOrgRole: null,
      leaderOrgUnitId: null,
      scopedZoneOrgUnitIds: [],
      orgHierarchyEnabled: true,
      isDeputy: false,
      isOrgAssistant: false,
      leaderProvinceId: null,
      leaderBranchId: 'b1',
      deputyBranchIds: [],
      deputyProvinceIds: [],
    });
    const result = await service.list(userB as never, churchB);
    expect(result.packages).toEqual([]);
  });

  it('list is tenant scoped via visible org units', async () => {
    const { service, prisma, access } = build();
    access.assertCanAccess.mockResolvedValue({
      role: 'zonalLeader',
      hubOrgRole: null,
      leaderOrgUnitId: 'zone-1',
      scopedZoneOrgUnitIds: ['zone-1'],
      orgHierarchyEnabled: true,
      isDeputy: false,
      isOrgAssistant: false,
      leaderProvinceId: 'p1',
      leaderBranchId: null,
      deputyBranchIds: [],
      deputyProvinceIds: [],
    });
    prisma.cellOrgUnit.findMany.mockResolvedValue([
      { id: 'zone-1', parentId: null, cellProvinceId: 'p1' },
      { id: 'zone-2', parentId: null, cellProvinceId: 'p1' },
    ]);
    await service.list(userB as never, churchB);
    expect(prisma.cellReportPackage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          churchId: churchB,
          orgUnitId: { in: ['zone-1'] },
        }),
      }),
    );
  });

  it('return is denied for zonal leader (cannot return own zone package)', async () => {
    const { service, access, prisma } = build();
    access.assertCanAccess.mockResolvedValue({
      role: 'zonalLeader',
      hubOrgRole: null,
      leaderOrgUnitId: 'zone-1',
      scopedZoneOrgUnitIds: ['zone-1'],
      orgHierarchyEnabled: true,
      isDeputy: false,
      isOrgAssistant: false,
      leaderProvinceId: 'p1',
      leaderBranchId: null,
      deputyBranchIds: [],
      deputyProvinceIds: [],
    });
    prisma.church.findFirst.mockResolvedValue({
      settings: { ministryCellsOrgHierarchy: true },
    });
    prisma.cellOrgUnit.findMany.mockResolvedValue([
      { id: 'zone-1', parentId: 'dist-1', cellProvinceId: 'p1' },
      { id: 'dist-1', parentId: 'prov-1', cellProvinceId: 'p1' },
    ]);
    prisma.cellReportPackage.findFirst.mockResolvedValue({
      id: 'pkg-1',
      churchId: churchB,
      orgUnitId: 'zone-1',
      status: 'SUBMITTED',
      levelKey: 'ZONE',
      periodKind: 'WEEKLY',
      periodStart: new Date(),
      periodEnd: new Date(),
      summary: {},
      submittedAt: new Date(),
      onBehalf: false,
      returnedAt: null,
      returnReason: null,
      orgUnit: { name: 'Zone 1' },
      items: [],
    });
    prisma.cellOrgUnit.findFirst.mockResolvedValue({
      id: 'zone-1',
      parentId: 'dist-1',
      leaderUserId: 'z-leader',
    });
    await expect(
      service.returnPackage(userB as never, churchB, 'pkg-1', { reason: 'needs more detail' }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('getOne is not found when package id belongs to another tenant', async () => {
    const { service, access, prisma } = build();
    access.assertCanAccess.mockResolvedValue({
      role: 'admin',
      hubOrgRole: null,
      leaderOrgUnitId: null,
      scopedZoneOrgUnitIds: [],
      orgHierarchyEnabled: true,
      isDeputy: false,
      isOrgAssistant: false,
      leaderProvinceId: null,
      leaderBranchId: null,
      deputyBranchIds: [],
      deputyProvinceIds: [],
    });
    prisma.church.findFirst.mockResolvedValue({
      settings: { ministryCellsOrgHierarchy: true },
    });
    prisma.cellOrgUnit.findMany.mockResolvedValue([]);
    prisma.cellReportPackage.findFirst.mockResolvedValue(null);
    await expect(service.getOne(userB as never, churchB, churchA)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('deputy hub leader cannot return packages', async () => {
    const { service, access, prisma } = build();
    access.assertCanAccess.mockResolvedValue({
      role: 'districtLeader',
      hubOrgRole: null,
      leaderOrgUnitId: 'dist-1',
      scopedZoneOrgUnitIds: [],
      orgHierarchyEnabled: true,
      isDeputy: true,
      isOrgAssistant: false,
      leaderProvinceId: 'p1',
      leaderBranchId: null,
      deputyBranchIds: [],
      deputyProvinceIds: [],
    });
    prisma.church.findFirst.mockResolvedValue({
      settings: { ministryCellsOrgHierarchy: true },
    });
    prisma.cellOrgUnit.findMany.mockResolvedValue([
      { id: 'zone-1', parentId: 'dist-1', cellProvinceId: 'p1' },
      { id: 'dist-1', parentId: null, cellProvinceId: 'p1' },
    ]);
    prisma.cellReportPackage.findFirst.mockResolvedValue({
      id: 'pkg-1',
      churchId: churchB,
      orgUnitId: 'zone-1',
      status: 'SUBMITTED',
      levelKey: 'ZONE',
      periodKind: 'WEEKLY',
      periodStart: new Date(),
      periodEnd: new Date(),
      summary: {},
      submittedAt: new Date(),
      onBehalf: false,
      returnedAt: null,
      returnReason: null,
    });
    await expect(
      service.returnPackage(userB as never, churchB, 'pkg-1', { reason: 'incomplete roll-up' }),
    ).rejects.toMatchObject({ status: 403 });
  });
});