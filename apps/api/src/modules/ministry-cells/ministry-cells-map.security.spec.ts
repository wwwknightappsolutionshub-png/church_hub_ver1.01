import { ForbiddenException } from '@nestjs/common';
import { MinistryCellsMapService } from './ministry-cells-map.service';

describe('Ministry cells map tenant scoping', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const userA = { userId: 'user-a', churchId: churchA, roles: ['ADMIN'] as string[] };

  it('uses church-scoped branch query from access context', async () => {
    const prisma = {
      cellBranch: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const access = {
      assertCanAccess: jest.fn().mockResolvedValue({
        role: 'admin',
        leaderBranchId: null,
        leaderProvinceId: null,
        deputyBranchIds: [],
        deputyProvinceIds: [],
      }),
    };
    const geo = { lookupPostcode: jest.fn() };
    const cache = { get: jest.fn().mockResolvedValue(null), set: jest.fn() };

    const service = new MinistryCellsMapService(
      prisma as never,
      access as never,
      geo as never,
      cache as never,
    );
    await service.getCellMapPins(userA as never, churchA);

    expect(prisma.cellBranch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ churchId: churchA }),
      }),
    );
  });

  it('returns no branches for cell leader with empty branch scope', async () => {
    const prisma = {
      cellBranch: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const access = {
      assertCanAccess: jest.fn().mockResolvedValue({
        role: 'cellLeader',
        leaderBranchId: null,
        leaderProvinceId: null,
        deputyBranchIds: [],
        deputyProvinceIds: [],
      }),
    };
    const geo = { lookupPostcode: jest.fn() };
    const cache = { get: jest.fn().mockResolvedValue(null), set: jest.fn() };

    const service = new MinistryCellsMapService(
      prisma as never,
      access as never,
      geo as never,
      cache as never,
    );
    await service.getCellMapPins(userA as never, churchA);

    expect(prisma.cellBranch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ churchId: churchA, id: { in: [] } }),
      }),
    );
  });

  it('revision uses tenant scope and returns stable hash without geocode', async () => {
    const prisma = {
      cellBranch: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'b1',
            postcode: 'SW1A 1AA',
            updatedAt: new Date('2026-01-01T00:00:00.000Z'),
          },
        ]),
        count: jest.fn().mockResolvedValue(1),
      },
    };
    const access = {
      assertCanAccess: jest.fn().mockResolvedValue({
        role: 'admin',
        leaderBranchId: null,
        leaderProvinceId: null,
        deputyBranchIds: [],
        deputyProvinceIds: [],
      }),
    };
    const service = new MinistryCellsMapService(
      prisma as never,
      access as never,
      {} as never,
      { get: jest.fn(), set: jest.fn() } as never,
    );
    const rev = await service.getCellMapRevision(userA as never, churchA);
    expect(rev.pinCount).toBe(1);
    expect(rev.revision).toHaveLength(16);
    expect(prisma.cellBranch.findMany).toHaveBeenCalled();
    expect(prisma.cellBranch.count).toHaveBeenCalled();
  });

  it('denies when access service rejects user', async () => {
    const access = {
      assertCanAccess: jest.fn().mockRejectedValue(new ForbiddenException()),
    };
    const cache = { get: jest.fn(), set: jest.fn() };
    const service = new MinistryCellsMapService({} as never, access as never, {} as never, cache as never);

    await expect(service.getCellMapPins(userA as never, churchA)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});