import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { CellOrgHierarchyService } from './cell-org-hierarchy.service';

describe('CellOrgHierarchyService drag-and-drop', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const zoneA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const branchA = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

  function build() {
    const prisma = {
      church: {
        findFirst: jest.fn().mockResolvedValue({
          settings: { ministryCellsOrgHierarchy: true },
        }),
      },
      cellOrgMigration: { findFirst: jest.fn().mockResolvedValue(null) },
      cellOrgUnit: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
      },
      cellBranch: {
        findFirst: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const access = {
      assertCanAccess: jest.fn().mockResolvedValue({
        role: 'admin',
        leaderProvinceId: null,
        leaderOrgUnitId: null,
        scopedZoneOrgUnitIds: [],
      }),
      assertLeadership: jest.fn(),
      resolveRole: jest.fn(),
    };
    const securityAudit = { append: jest.fn() };
    const geo = { lookupPostcode: jest.fn() };
    return {
      service: new CellOrgHierarchyService(
        prisma as never,
        access as never,
        securityAudit as never,
        geo as never,
      ),
      prisma,
      access,
      securityAudit,
    };
  }

  const user = { userId: 'admin-1', churchId: churchA, email: 'a@test' } as never;

  it('assignBranchToZone rejects provincial leader (hub manager only)', async () => {
    const { service, access } = build();
    access.resolveRole.mockResolvedValue({
      role: 'provincialLeader',
      leaderProvinceId: 'prov-1',
      leaderOrgUnitId: null,
      scopedZoneOrgUnitIds: [],
      isDeputy: false,
      isOrgAssistant: false,
    });
    await expect(
      service.assignBranchToZone(user, churchA, zoneA, branchA),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('assignBranchToZone scopes branch by churchId (IDOR)', async () => {
    const { service, access, prisma } = build();
    access.resolveRole.mockResolvedValue({
      role: 'admin',
      leaderProvinceId: null,
      leaderOrgUnitId: null,
      scopedZoneOrgUnitIds: [],
    });
    prisma.cellOrgUnit.findFirst.mockResolvedValue({
      id: zoneA,
      levelKey: 'ZONE',
      parentId: 'dist-1',
      cellProvinceId: 'prov-cell-1',
    });
    prisma.cellBranch.findFirst.mockResolvedValue(null);
    await expect(
      service.assignBranchToZone(user, churchA, zoneA, branchA),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.cellBranch.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: branchA, churchId: churchA },
      }),
    );
  });

  it('assignBranchToZone returns not found when zone is outside church (IDOR)', async () => {
    const { service, access, prisma } = build();
    access.resolveRole.mockResolvedValue({
      role: 'wsfAdmin',
      leaderProvinceId: null,
      leaderOrgUnitId: null,
      scopedZoneOrgUnitIds: [],
    });
    prisma.cellOrgUnit.findFirst.mockResolvedValue(null);
    await expect(
      service.assignBranchToZone(user, churchA, zoneA, branchA),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.cellOrgUnit.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: zoneA, churchId: churchA },
      }),
    );
  });
});