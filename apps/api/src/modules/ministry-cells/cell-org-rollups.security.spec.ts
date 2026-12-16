import { ForbiddenException } from '@nestjs/common';
import { CellOrgRollupsService } from './cell-org-rollups.service';

describe('CellOrgRollupsService IDOR', () => {
  const churchA = '11111111-1111-4111-8111-111111111111';
  const churchB = '22222222-2222-4222-8222-222222222222';

  const userB = {
    userId: 'user-b',
    churchId: churchB,
    roles: ['ADMIN'] as string[],
  };

  function buildAssertAccess(role: string, churchId: string, orgEnabled: boolean) {
    return {
      assertCanAccess: jest.fn().mockImplementation(async (_user: unknown, cid: string) => {
        if (cid !== churchId) throw new ForbiddenException('Workspace mismatch');
        return {
          role,
          leaderBranchId: null,
          leaderProvinceId: null,
          leaderOrgUnitId: null,
          scopedZoneOrgUnitIds: [],
          orgHierarchyEnabled: orgEnabled,
          isDeputy: false,
          isOrgAssistant: false,
          deputyBranchIds: [],
          deputyProvinceIds: [],
        };
      }),
    };
  }

  it('rejects cell leader role', async () => {
    const access = buildAssertAccess('cellLeader', churchB, true);
    const prisma = {
      cellOrgUnit: { findMany: jest.fn() },
      cellBranch: { findMany: jest.fn() },
      cellAttendance: { findMany: jest.fn() },
      cellReport: { findMany: jest.fn() },
    };
    const service = new CellOrgRollupsService(prisma as never, access as never);

    await expect(service.getRollups(userB as never, churchB, {})).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('returns empty units when hierarchy disabled', async () => {
    const access = buildAssertAccess('admin', churchB, false);
    const prisma = {
      cellOrgUnit: { findMany: jest.fn() },
      cellBranch: { findMany: jest.fn() },
      cellAttendance: { findMany: jest.fn() },
      cellReport: { findMany: jest.fn() },
    };
    const service = new CellOrgRollupsService(prisma as never, access as never);

    const result = await service.getRollups(userB as never, churchB, {});
    expect(result.orgHierarchyEnabled).toBe(false);
    expect(result.units).toEqual([]);
    expect(prisma.cellOrgUnit.findMany).not.toHaveBeenCalled();
  });

  it('cannot read another church rollups', async () => {
    const access = buildAssertAccess('admin', churchB, true);
    access.assertCanAccess.mockImplementation(async () => {
      throw new ForbiddenException('Workspace mismatch');
    });
    const service = new CellOrgRollupsService({} as never, access as never);

    await expect(service.getRollups(userB as never, churchA, {})).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});