import { MembershipService } from './membership.service';

describe('MembershipService stats tenant scope (IDOR contract)', () => {
  const churchId = '11111111-1111-4111-8111-111111111111';

  const prisma = {
    member: {
      groupBy: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
    family: { count: jest.fn().mockResolvedValue(0) },
    serviceUnit: { count: jest.fn().mockResolvedValue(0) },
  };
  const registry = {
    ensureRegistryDefaults: jest.fn().mockResolvedValue(undefined),
    countChurchUnits: jest.fn().mockResolvedValue(0),
    countChildrenChurch: jest.fn().mockResolvedValue(0),
  };

  const service = new MembershipService(
    prisma as never,
    {} as never,
    registry as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  it('getStats aggregates only within churchId', async () => {
    await service.getStats(churchId);
    expect(prisma.member.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { churchId },
      }),
    );
  });
});