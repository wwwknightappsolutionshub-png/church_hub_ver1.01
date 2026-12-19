import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MinistryCellsService } from './ministry-cells.service';

describe('MinistryCellsService org ministers roster', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const churchBProvince = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const replacementId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  function makeService(overrides?: {
    assertLeadership?: jest.Mock;
    provinceFindFirst?: jest.Mock;
    unitFindFirst?: jest.Mock;
    userFindFirst?: jest.Mock;
  }) {
    const access = {
      assertCanAccess: jest.fn().mockResolvedValue({ role: 'cellLeader', leaderBranchId: 'b1' }),
      assertLeadership:
        overrides?.assertLeadership ??
        jest.fn().mockRejectedValue(new ForbiddenException('Church admin or pastor access required')),
    };
    const prisma = {
      user: {
        count: jest.fn(),
        findFirst: overrides?.userFindFirst ?? jest.fn().mockResolvedValue({ id: replacementId }),
      },
      cellProvince: {
        findFirst: overrides?.provinceFindFirst ?? jest.fn().mockResolvedValue(null),
      },
      cellOrgUnit: {
        findFirst: overrides?.unitFindFirst ?? jest.fn().mockResolvedValue(null),
      },
    };
    const svc = new MinistryCellsService(
      prisma as never,
      access as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    return { svc, prisma, access };
  }

  it('listOrgMinisters rejects users without hub leadership', async () => {
    const { svc } = makeService();
    const user = { userId: 'u1', churchId: churchA } as never;
    await expect(svc.listOrgMinisters(user, churchA, 'zone')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('replaceOrgMinister rejects users without hub management', async () => {
    const { svc } = makeService();
    const user = { userId: 'u1', churchId: churchA } as never;
    await expect(
      svc.replaceOrgMinister(user, churchA, 'province', churchBProvince, replacementId),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('replaceOrgMinister cannot reassign a province from another church', async () => {
    const provinceFindFirst = jest.fn().mockResolvedValue(null);
    const unitFindFirst = jest.fn().mockResolvedValue(null);
    const { svc, prisma } = makeService({
      assertLeadership: jest.fn().mockResolvedValue({ role: 'admin' }),
      provinceFindFirst,
      unitFindFirst,
    });
    const user = { userId: 'u1', churchId: churchA } as never;
    await expect(
      svc.replaceOrgMinister(user, churchA, 'province', churchBProvince, replacementId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.cellProvince.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: churchBProvince, churchId: churchA },
      }),
    );
    expect(prisma.cellOrgUnit.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: churchBProvince, churchId: churchA, levelKey: 'PROVINCE' },
      }),
    );
  });

  it('replaceOrgMinister rejects replacement users outside the church', async () => {
    const userFindFirst = jest.fn().mockResolvedValue(null);
    const { svc, prisma } = makeService({
      assertLeadership: jest.fn().mockResolvedValue({ role: 'admin' }),
      userFindFirst,
    });
    const user = { userId: 'u1', churchId: churchA } as never;
    await expect(
      svc.replaceOrgMinister(user, churchA, 'district', churchBProvince, replacementId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: replacementId, churchId: churchA, isActive: true },
      }),
    );
  });

  it('legacy provincial replace only updates province-level org units, not district or zone seats', async () => {
    const provinceId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const formerLeader = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const orgUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
    const securityAudit = { append: jest.fn().mockResolvedValue(undefined) };
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue({ id: replacementId }) },
      cellProvince: {
        findFirst: jest.fn().mockImplementation(({ where }: { where: { id?: string; leaderUserId?: string } }) => {
          if (where.id === provinceId) {
            return Promise.resolve({
              id: provinceId,
              name: 'North',
              leaderUserId: formerLeader,
            });
          }
          if (where.leaderUserId) {
            return Promise.resolve(null);
          }
          return Promise.resolve(null);
        }),
      },
      cellOrgUnit: {
        findFirst: jest.fn().mockResolvedValue(null),
        updateMany: orgUpdateMany,
      },
    };

    const access = {
      assertCanAccess: jest.fn(),
      assertLeadership: jest.fn().mockResolvedValue({ role: 'admin' }),
    };

    const svc = new MinistryCellsService(
      prisma as never,
      access as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      securityAudit as never,
      {} as never,
      {} as never,
    );

    jest.spyOn(svc, 'updateProvince').mockResolvedValue({ id: provinceId } as never);

    const user = { userId: 'u1', churchId: churchA } as never;
    await svc.replaceOrgMinister(user, churchA, 'province', provinceId, replacementId);

    expect(orgUpdateMany).toHaveBeenCalledWith({
      where: { churchId: churchA, cellProvinceId: provinceId, levelKey: 'PROVINCE' },
      data: { leaderUserId: replacementId },
    });
    expect(securityAudit.append).toHaveBeenCalledTimes(2);
  });

  it('replaceOrgMinister rejects replacements already leading another org unit', async () => {
    const unitId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const existingLeader = '11111111-1111-4111-8111-111111111111';
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue({ id: replacementId }) },
      cellProvince: { findFirst: jest.fn().mockResolvedValue(null) },
      cellOrgUnit: {
        findFirst: jest.fn().mockImplementation(({ where }: { where: { id?: string; leaderUserId?: string } }) => {
          if (where.leaderUserId === replacementId) {
            return Promise.resolve({
              id: 'other-unit',
              name: 'Zone B',
              levelKey: 'ZONE',
            });
          }
          if (where.id === unitId) {
            return Promise.resolve({
              id: unitId,
              name: 'District A',
              leaderUserId: existingLeader,
              cellProvinceId: null,
            });
          }
          return Promise.resolve(null);
        }),
        updateMany: jest.fn(),
      },
    };
    const access = {
      assertCanAccess: jest.fn(),
      assertLeadership: jest.fn().mockResolvedValue({ role: 'admin' }),
    };
    const svc = new MinistryCellsService(
      prisma as never,
      access as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { append: jest.fn() } as never,
      {} as never,
      {} as never,
    );

    const user = { userId: 'u1', churchId: churchA } as never;
    await expect(
      svc.replaceOrgMinister(user, churchA, 'district', unitId, replacementId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.cellOrgUnit.updateMany).not.toHaveBeenCalled();
  });

  it('replaceOrgMinister rejects district replacement without WSF_DISTRICT_MINISTER role', async () => {
    const unitId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const existingLeader = '11111111-1111-4111-8111-111111111111';
    const userFindFirst = jest
      .fn()
      .mockResolvedValueOnce({ id: replacementId })
      .mockResolvedValueOnce(null);
    const prisma = {
      user: { findFirst: userFindFirst },
      cellProvince: { findFirst: jest.fn().mockResolvedValue(null) },
      cellOrgUnit: {
        findFirst: jest.fn().mockImplementation(({ where }: { where: { id?: string; leaderUserId?: string } }) => {
          if (where.leaderUserId === replacementId) return Promise.resolve(null);
          if (where.id === unitId) {
            return Promise.resolve({
              id: unitId,
              name: 'District A',
              leaderUserId: existingLeader,
              cellProvinceId: null,
            });
          }
          return Promise.resolve(null);
        }),
        updateMany: jest.fn(),
      },
    };
    const access = {
      assertCanAccess: jest.fn(),
      assertLeadership: jest.fn().mockResolvedValue({ role: 'admin' }),
    };
    const svc = new MinistryCellsService(
      prisma as never,
      access as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { append: jest.fn() } as never,
      {} as never,
      {} as never,
    );
    const user = { userId: 'u1', churchId: churchA } as never;
    await expect(
      svc.replaceOrgMinister(user, churchA, 'district', unitId, replacementId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.cellOrgUnit.updateMany).not.toHaveBeenCalled();
  });
});
