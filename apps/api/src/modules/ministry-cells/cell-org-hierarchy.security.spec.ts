import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { CellOrgHierarchyService } from './cell-org-hierarchy.service';

describe('CellOrgHierarchyService security', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const churchB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  function build() {
    const prisma = {
      church: {
        findFirst: jest.fn().mockResolvedValue({
          settings: { ministryCellsOrgHierarchy: true },
        }),
        update: jest.fn(),
        findUnique: jest.fn(),
      },
      cellOrgMigration: { findFirst: jest.fn().mockResolvedValue(null) },
      cellOrgUnit: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
        create: jest.fn(),
        count: jest.fn(),
      },
      cellOrgUnitAssistant: { deleteMany: jest.fn(), createMany: jest.fn() },
      cellProvince: { updateMany: jest.fn() },
      user: { findFirst: jest.fn() },
    };
    const access = {
      assertCanAccess: jest.fn().mockResolvedValue({
        role: 'admin',
        leaderProvinceId: null,
        leaderOrgUnitId: null,
        scopedZoneOrgUnitIds: [],
      }),
      assertLeadership: jest.fn().mockResolvedValue({
        role: 'admin',
        leaderProvinceId: null,
        leaderOrgUnitId: null,
        scopedZoneOrgUnitIds: [],
      }),
      assertModuleEnabled: jest.fn(),
      resolveRole: jest.fn(),
    };
    const securityAudit = { append: jest.fn() };
    const geo = { lookupPostcode: jest.fn().mockResolvedValue({ postcode: 'N1 1AA' }) };
    const service = new CellOrgHierarchyService(
      prisma as never,
      access as never,
      securityAudit as never,
      geo as never,
    );
    return { service, access, prisma };
  }

  it('patchLadder rejects non-admin', async () => {
    const { service, access } = build();
    access.assertLeadership.mockRejectedValue(new ForbiddenException());
    await expect(
      service.patchLadder(
        { userId: 'u1', churchId: churchA, email: 'm@test' } as never,
        churchA,
        { levels: [{ key: 'province', label: 'Province', enabled: true }] },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('getTree scopes units for zonal leader', async () => {
    const { service, prisma, access } = build();
    access.assertCanAccess.mockResolvedValue({
      role: 'zonalLeader',
      leaderOrgUnitId: 'zone-a',
      leaderProvinceId: 'prov-1',
      scopedZoneOrgUnitIds: ['zone-a'],
    });
    prisma.cellOrgUnit.findMany.mockResolvedValue([
      {
        id: 'zone-a',
        levelKey: 'ZONE',
        name: 'Zone A',
        parentId: 'dist-1',
        leaderUserId: null,
        cellProvinceId: null,
        assistants: [],
        children: [],
        zoneBranches: [],
      },
      {
        id: 'zone-b',
        levelKey: 'ZONE',
        name: 'Zone B',
        parentId: 'dist-1',
        leaderUserId: null,
        cellProvinceId: null,
        assistants: [],
        children: [],
        zoneBranches: [],
      },
    ]);
    const tree = await service.getTree(
      { userId: 'zl', churchId: churchA, roles: [] } as never,
      churchA,
    );
    expect(tree.units).toHaveLength(1);
    expect(tree.units[0]?.id).toBe('zone-a');
  });

  it('getTree requires ministry cells access', async () => {
    const { service, access } = build();
    access.assertCanAccess.mockRejectedValue(new ForbiddenException('denied'));
    await expect(
      service.getTree({ userId: 'u1', churchId: churchB, roles: ['ADMIN'] } as never, churchB),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(access.assertCanAccess).toHaveBeenCalled();
  });

  it('patchUnit allows dual cell minister + zonal leader to edit own zone', async () => {
    const { service, prisma, access } = build();
    access.resolveRole.mockResolvedValue({
      role: 'cellLeader',
      leaderBranchId: 'branch-1',
      hubOrgRole: 'zonalLeader',
      leaderOrgUnitId: 'zone-a',
      leaderProvinceId: 'prov-1',
      scopedZoneOrgUnitIds: ['zone-a'],
      orgHierarchyEnabled: true,
      isDeputy: false,
      isOrgAssistant: false,
    });
    prisma.cellOrgUnit.findFirst
      .mockResolvedValueOnce({
        id: 'zone-a',
        churchId: churchA,
        levelKey: 'ZONE',
        name: 'Zone A',
        parentId: null,
        leaderUserId: 'zl',
        cellProvinceId: 'prov-1',
      })
      .mockResolvedValueOnce(null);
    prisma.cellOrgUnit.updateMany.mockResolvedValue({ count: 1 });
    prisma.cellOrgUnitAssistant.deleteMany.mockResolvedValue({ count: 0 });
    prisma.user.findFirst.mockResolvedValue({ id: 'zl' });

    await service.patchUnit(
      { userId: 'zl', churchId: churchA, roles: [] } as never,
      churchA,
      'zone-a',
      { name: 'Zone A North' },
    );
    expect(prisma.cellOrgUnit.updateMany).toHaveBeenCalled();
  });

  it('patchUnit returns not found when unit is outside church', async () => {
    const { service, prisma, access } = build();
    access.resolveRole.mockResolvedValue({ role: 'admin', leaderProvinceId: null });
    prisma.cellOrgUnit.findFirst.mockResolvedValue(null);
    await expect(
      service.patchUnit(
        { userId: 'admin', churchId: churchA, roles: ['ADMIN'] } as never,
        churchA,
        '00000000-0000-4000-8000-000000000099',
        { name: 'X' },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.cellOrgUnit.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ churchId: churchA }),
      }),
    );
  });
});