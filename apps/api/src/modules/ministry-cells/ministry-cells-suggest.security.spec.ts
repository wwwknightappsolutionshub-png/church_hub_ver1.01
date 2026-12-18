import { ForbiddenException } from '@nestjs/common';
import { MinistryCellsSuggestService } from './ministry-cells-suggest.service';

describe('Ministry cells suggest security', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const churchB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const userA = { userId: 'user-a', churchId: churchA, roles: ['ADMIN'] as string[] };

  it('scopes branch lookup to churchId', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      cellProvince: { findMany: jest.fn().mockResolvedValue([]) },
      cellBranch: { findMany },
      church: {
        findUnique: jest.fn().mockResolvedValue({ settings: { ministryCellsOrgHierarchy: false } }),
      },
      cellOrgUnit: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const access = {
      assertModuleEnabled: jest.fn(),
      isChurchLeadership: jest.fn().mockReturnValue(true),
      resolveRole: jest.fn(),
    };
    const service = new MinistryCellsSuggestService(
      prisma as never,
      { lookupPostcode: jest.fn() } as never,
      { get: jest.fn(), set: jest.fn() } as never,
      access as never,
      { canManageMembers: jest.fn() } as never,
      { getEstablishmentAccessForUser: jest.fn() } as never,
    );

    await service.suggestForPostcode(userA as never, churchA, 'N1 1AA');

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ churchId: churchA }) }),
    );
    expect(findMany.mock.calls[0][0].where.churchId).not.toBe(churchB);
  });

  it('denies cross-tenant workspace', async () => {
    const access = {
      assertModuleEnabled: jest.fn(),
      isChurchLeadership: jest.fn().mockReturnValue(false),
      resolveRole: jest.fn().mockResolvedValue({ role: 'none' }),
    };
    const service = new MinistryCellsSuggestService(
      {} as never,
      {} as never,
      {} as never,
      access as never,
      {
        canManageMembers: jest.fn().mockResolvedValue(false),
      } as never,
      {
        getEstablishmentAccessForUser: jest.fn().mockResolvedValue({ canMutate: false, canCreate: false, canAssignWsf: false }),
      } as never,
    );

    await expect(
      service.suggestForPostcode(
        { userId: 'u', churchId: churchA, roles: [] } as never,
        churchB,
        'N1 1AA',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('resolveBestBranchId rejects cross-tenant branch ids', async () => {
    const prisma = {
      cellProvince: { findMany: jest.fn().mockResolvedValue([]) },
      cellBranch: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'branch-other-tenant',
            name: 'Ghost',
            postcode: 'N1 1AA',
            location: null,
            provinceId: null,
            province: null,
          },
        ]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      church: {
        findUnique: jest.fn().mockResolvedValue({ settings: { ministryCellsOrgHierarchy: false } }),
      },
      cellOrgUnit: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const access = {
      assertModuleEnabled: jest.fn(),
    };
    const service = new MinistryCellsSuggestService(
      prisma as never,
      { lookupPostcode: jest.fn() } as never,
      { get: jest.fn().mockResolvedValue(null), set: jest.fn() } as never,
      access as never,
      { canManageMembers: jest.fn() } as never,
      { getEstablishmentAccessForUser: jest.fn() } as never,
    );
    const id = await service.resolveBestBranchId(churchA, 'N1 1AA');
    expect(id).toBeNull();
    expect(prisma.cellBranch.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: expect.any(String), churchId: churchA },
      }),
    );
  });
});