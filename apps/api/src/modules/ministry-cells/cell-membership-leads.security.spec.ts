import { ForbiddenException } from '@nestjs/common';
import { CellMembershipLeadsService } from './cell-membership-leads.service';

describe('CellMembershipLeadsService IDOR', () => {
  const churchA = '11111111-1111-4111-8111-111111111111';
  const churchB = '22222222-2222-4222-8222-222222222222';
  const provinceA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const branchInA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const followUpId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  const provincialB = {
    userId: 'user-b',
    churchId: churchB,
    roles: [] as string[],
  };

  function build() {
    const prisma = {
      cellProvince: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      cellBranch: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      followUp: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
      },
      church: { findUnique: jest.fn() },
      notification: { create: jest.fn() },
    };
    const access = {
      assertCellMembershipLeadsHub: jest.fn().mockResolvedValue({
        role: 'provincialLeader',
        leaderProvinceId: 'other-province',
        scopedZoneOrgUnitIds: [],
        orgHierarchyEnabled: false,
      }),
    };
    const suggest = {
      resolveBestBranchId: jest.fn().mockResolvedValue(branchInA),
    };
    const service = new CellMembershipLeadsService(
      prisma as never,
      access as never,
      suggest as never,
      {} as never,
      { append: jest.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
    );
    return { service, prisma, access };
  }

  it('list omits leads outside provincial scope', async () => {
    const { service, prisma, access } = build();
    access.assertCellMembershipLeadsHub.mockResolvedValue({
      role: 'provincialLeader',
      leaderProvinceId: provinceA,
      scopedZoneOrgUnitIds: [],
      orgHierarchyEnabled: false,
    });
    prisma.followUp.findMany.mockResolvedValue([
      {
        id: followUpId,
        contactName: 'Test Lead',
        contactPostcode: 'DA1 1AA',
        contactAddressLine: null,
        contactAddressSource: null,
        wsfCellBranchId: branchInA,
        contactEmail: null,
        createdAt: new Date(),
        wsfCellBranch: { id: branchInA, name: 'Cell', provinceId: 'other-province' },
      },
    ]);
    prisma.cellBranch.findFirst.mockResolvedValue({
      provinceId: 'other-province',
      zoneOrgUnitId: null,
    });

    const result = await service.list(provincialB as never, churchB);
    expect(result.items).toHaveLength(0);
  });

  it('assign rejects lead outside provincial scope', async () => {
    const { service, prisma, access } = build();
    access.assertCellMembershipLeadsHub.mockResolvedValue({
      role: 'provincialLeader',
      leaderProvinceId: provinceA,
      scopedZoneOrgUnitIds: [],
      orgHierarchyEnabled: false,
    });
    prisma.followUp.findFirst.mockResolvedValue({
      id: followUpId,
      contactName: 'Test',
      contactEmail: null,
      memberId: null,
      wsfCellBranchId: branchInA,
      contactPostcode: 'DA1 1AA',
    });
    prisma.cellBranch.findFirst
      .mockResolvedValueOnce({ provinceId: 'other-province', zoneOrgUnitId: null })
      .mockResolvedValue({
        id: branchInA,
        name: 'Cell',
        provinceId: 'other-province',
        zoneOrgUnitId: null,
        leader: null,
      });

    await expect(
      service.assign(
        provincialB as never,
        churchB,
        followUpId,
        { branchId: branchInA },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('assign rejects target branch outside provincial scope', async () => {
    const { service, prisma, access } = build();
    const branchInProvince = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    access.assertCellMembershipLeadsHub.mockResolvedValue({
      role: 'provincialLeader',
      leaderProvinceId: provinceA,
      scopedZoneOrgUnitIds: [],
      orgHierarchyEnabled: false,
    });
    prisma.followUp.findFirst.mockResolvedValue({
      id: followUpId,
      contactName: 'Test',
      contactEmail: null,
      memberId: null,
      wsfCellBranchId: branchInProvince,
      contactPostcode: 'DA1 1AA',
    });
    prisma.cellBranch.findFirst
      .mockResolvedValueOnce({ provinceId: provinceA, zoneOrgUnitId: null })
      .mockResolvedValue({
        id: branchInA,
        name: 'Other province cell',
        provinceId: 'other-province',
        zoneOrgUnitId: null,
        leader: null,
      });

    await expect(
      service.assign(provincialB as never, churchB, followUpId, { branchId: branchInA }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('list omits leads outside zonal org scope', async () => {
    const zoneId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const { service, prisma, access } = build();
    access.assertCellMembershipLeadsHub.mockResolvedValue({
      role: 'zonalLeader',
      leaderProvinceId: provinceA,
      scopedZoneOrgUnitIds: [zoneId],
      orgHierarchyEnabled: true,
    });
    prisma.followUp.findMany.mockResolvedValue([
      {
        id: followUpId,
        contactName: 'Out of zone',
        contactPostcode: 'DA1 1AA',
        contactAddressLine: null,
        contactAddressSource: null,
        wsfCellBranchId: branchInA,
        contactEmail: null,
        createdAt: new Date(),
        wsfCellBranch: { id: branchInA, name: 'Cell', provinceId: provinceA },
      },
    ]);
    prisma.cellBranch.findFirst.mockResolvedValue({
      provinceId: provinceA,
      zoneOrgUnitId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
    });

    const result = await service.list(provincialB as never, churchB);
    expect(result.items).toHaveLength(0);
  });
});