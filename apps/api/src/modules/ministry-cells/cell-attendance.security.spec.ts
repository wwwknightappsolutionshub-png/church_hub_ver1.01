import { ForbiddenException } from '@nestjs/common';
import { MinistryCellsAccessService } from './ministry-cells-access.service';
import type { MinistryCellsResolved } from './ministry-cells-access.service';

describe('Cell attendance comments (session security)', () => {
  const churchId = 'church-wsf-att';
  const branchId = 'branch-in-zone';

  const zonalCtx: MinistryCellsResolved = {
    role: 'zonalLeader',
    leaderBranchId: null,
    leaderProvinceId: 'prov-1',
    leaderOrgUnitId: 'zone-1',
    hubOrgRole: null,
    scopedZoneOrgUnitIds: ['zone-1'],
    orgHierarchyEnabled: true,
    isDeputy: false,
    isOrgAssistant: false,
    deputyRole: null,
    deputyBranchIds: [],
    deputyProvinceIds: [],
  };

  const ministerCtx: MinistryCellsResolved = {
    ...zonalCtx,
    role: 'cellLeader',
    leaderBranchId: branchId,
  };

  const wsfAdminCtx: MinistryCellsResolved = {
    ...zonalCtx,
    role: 'wsfAdmin',
    scopedZoneOrgUnitIds: [],
  };

  function accessForZonalLeader() {
    const prisma = {
      church: {
        findUnique: jest.fn().mockResolvedValue({
          settings: { ministryCellsOrgHierarchy: true },
        }),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue({ id: 'zonal-user' }),
      },
      userRole: { findMany: jest.fn().mockResolvedValue([]) },
      cellOrgUnit: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'zone-1',
          levelKey: 'ZONE',
          cellProvinceId: 'prov-1',
          parentId: 'dist-1',
        }),
      },
      cellOrgUnitAssistant: { findFirst: jest.fn().mockResolvedValue(null) },
      cellProvince: { findFirst: jest.fn().mockResolvedValue(null) },
      cellBranch: {
        findFirst: jest.fn().mockImplementation(
          ({ where }: { where: { id?: string; churchId?: string; zoneOrgUnitId?: { in?: string[] } } }) => {
            if (
              where.id === branchId &&
              where.churchId === churchId &&
              where.zoneOrgUnitId?.in?.includes('zone-1')
            ) {
              return Promise.resolve({ id: branchId, leaderUserId: 'minister-user' });
            }
            if (where.id === branchId && where.churchId === churchId && where.zoneOrgUnitId) {
              return Promise.resolve({ id: branchId, leaderUserId: 'minister-user' });
            }
            if (where.id === branchId && where.churchId === churchId) {
              return Promise.resolve({ id: branchId, leaderUserId: 'minister-user' });
            }
            return Promise.resolve(null);
          },
        ),
      },
      cellLeadershipDeputy: { findMany: jest.fn().mockResolvedValue([]) },
    };
    return new MinistryCellsAccessService(prisma as never);
  }

  it('hides attendance notes from zonal oversight roles', () => {
    const access = accessForZonalLeader();
    expect(access.canViewAttendanceNotes(zonalCtx, branchId)).toBe(false);
    expect(access.canViewAttendanceNotes(ministerCtx, branchId)).toBe(true);
    expect(access.canViewAttendanceNotes(wsfAdminCtx, branchId)).toBe(true);
  });

  it('denies zonal leader from writing WSF Secretary comments on in-scope branch', async () => {
    const access = accessForZonalLeader();
    const user = { userId: 'zonal-user', churchId, roles: [] } as never;
    await expect(access.assertCanWriteAttendanceNotes(user, churchId, branchId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('denies WSF_ADMIN from forging Secretary comments (read-only ops role)', async () => {
    const prisma = {
      church: {
        findUnique: jest.fn().mockResolvedValue({
          settings: { ministryCellsOrgHierarchy: true },
        }),
      },
      user: { findFirst: jest.fn().mockResolvedValue({ id: 'wsf-admin' }) },
      userRole: {
        findMany: jest.fn().mockResolvedValue([{ role: { name: 'WSF_ADMIN' } }]),
      },
      cellOrgUnit: { findFirst: jest.fn().mockResolvedValue(null) },
      cellOrgUnitAssistant: { findFirst: jest.fn().mockResolvedValue(null) },
      cellProvince: { findFirst: jest.fn().mockResolvedValue(null) },
      cellBranch: { findFirst: jest.fn().mockResolvedValue(null) },
      cellLeadershipDeputy: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const access = new MinistryCellsAccessService(prisma as never);
    const user = { userId: 'wsf-admin', churchId, roles: ['WSF_ADMIN'] } as never;
    await expect(access.assertCanWriteAttendanceNotes(user, churchId, branchId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});