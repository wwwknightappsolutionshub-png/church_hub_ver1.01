import { ForbiddenException } from '@nestjs/common';
import { MinistryCellsAccessService } from './ministry-cells-access.service';

describe('MinistryCellsAccessService org hierarchy roles', () => {
  const churchId = 'church-1';
  const userId = 'leader-1';

  function serviceWithOrg() {
    const prisma = {
      church: {
        findUnique: jest.fn().mockResolvedValue({
          settings: { ministryCellsOrgHierarchy: true },
        }),
      },
      userRole: { findMany: jest.fn().mockResolvedValue([]) },
      cellOrgUnit: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'zone-1',
          levelKey: 'ZONE',
          cellProvinceId: 'prov-1',
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      cellOrgUnitAssistant: { findFirst: jest.fn().mockResolvedValue(null) },
      cellProvince: { findFirst: jest.fn().mockResolvedValue(null) },
      user: { findFirst: jest.fn().mockResolvedValue({ id: userId, isActive: true }) },
      cellBranch: { findFirst: jest.fn().mockResolvedValue(null) },
      cellLeadershipDeputy: { findMany: jest.fn().mockResolvedValue([]) },
    };
    return { service: new MinistryCellsAccessService(prisma as never), prisma };
  }

  it('resolves zonal leader when org hierarchy enabled', async () => {
    const { service } = serviceWithOrg();
    const ctx = await service.resolveRole(
      { userId, churchId, roles: [] } as never,
      churchId,
    );
    expect(ctx.role).toBe('zonalLeader');
    expect(ctx.leaderOrgUnitId).toBe('zone-1');
    expect(ctx.orgHierarchyEnabled).toBe(true);
  });

  it('keeps cellLeader role when user also leads a zone org unit', async () => {
    const prisma = {
      church: {
        findUnique: jest.fn().mockResolvedValue({
          settings: { ministryCellsOrgHierarchy: true },
        }),
      },
      userRole: { findMany: jest.fn().mockResolvedValue([]) },
      cellBranch: {
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-1' }),
      },
      cellOrgUnit: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'zone-1',
          levelKey: 'ZONE',
          cellProvinceId: null,
          parentId: 'dist-1',
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      cellOrgUnitAssistant: { findFirst: jest.fn().mockResolvedValue(null) },
      cellProvince: { findFirst: jest.fn().mockResolvedValue(null) },
      cellLeadershipDeputy: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new MinistryCellsAccessService(prisma as never);
    const ctx = await service.resolveRole(
      { userId, churchId, roles: [] } as never,
      churchId,
    );
    expect(ctx.role).toBe('cellLeader');
    expect(ctx.leaderBranchId).toBe('branch-1');
    expect(ctx.leaderOrgUnitId).toBe('zone-1');
    expect(ctx.hubOrgRole).toBe('zonalLeader');
  });

  it('allows zonal leader into cell membership leads hub', async () => {
    const { service } = serviceWithOrg();
    const hub = await service.assertCellMembershipLeadsHub(
      { userId, churchId, roles: [] } as never,
      churchId,
    );
    expect(hub.role).toBe('zonalLeader');
    expect(hub.scopedZoneOrgUnitIds).toEqual(['zone-1']);
  });

  it('allows dual cell+zonal into leads hub via hubOrgRole', async () => {
    const prisma = {
      church: {
        findUnique: jest.fn().mockResolvedValue({
          settings: { ministryCellsOrgHierarchy: true },
        }),
      },
      userRole: { findMany: jest.fn().mockResolvedValue([]) },
      cellBranch: {
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-1' }),
      },
      cellOrgUnit: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'zone-1',
          levelKey: 'ZONE',
          cellProvinceId: 'prov-1',
          parentId: null,
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      cellOrgUnitAssistant: { findFirst: jest.fn().mockResolvedValue(null) },
      cellProvince: { findFirst: jest.fn().mockResolvedValue(null) },
      cellLeadershipDeputy: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new MinistryCellsAccessService(prisma as never);
    const hub = await service.assertCellMembershipLeadsHub(
      { userId, churchId, roles: [] } as never,
      churchId,
    );
    expect(hub.role).toBe('zonalLeader');
  });

  it('denies zonal leader access to branch outside scoped zone', async () => {
    const { service, prisma } = serviceWithOrg();
    prisma.cellBranch.findFirst.mockImplementation(
      ({ where }: { where: { id?: string; zoneOrgUnitId?: { in: string[] } } }) => {
        if (where.id === 'branch-out' && where.zoneOrgUnitId?.in?.includes('zone-1')) {
          return Promise.resolve(null);
        }
        return Promise.resolve(null);
      },
    );
    await expect(
      service.assertBranchAccess(
        { userId, churchId, roles: [] } as never,
        churchId,
        'branch-out',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows zonal leader access to branch inside scoped zone', async () => {
    const { service, prisma } = serviceWithOrg();
    prisma.cellBranch.findFirst.mockImplementation(
      ({ where }: { where: { id?: string; zoneOrgUnitId?: { in: string[] } } }) => {
        if (where.id === 'branch-in' && where.zoneOrgUnitId?.in?.includes('zone-1')) {
          return Promise.resolve({ id: 'branch-in' });
        }
        return Promise.resolve(null);
      },
    );
    const ctx = await service.assertBranchAccess(
      { userId, churchId, roles: [] } as never,
      churchId,
      'branch-in',
    );
    expect(ctx.role).toBe('zonalLeader');
    expect(ctx.scopedZoneOrgUnitIds).toEqual(['zone-1']);
  });
});