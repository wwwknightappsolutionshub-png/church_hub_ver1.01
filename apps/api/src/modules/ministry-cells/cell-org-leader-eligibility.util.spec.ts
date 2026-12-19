import { BadRequestException } from '@nestjs/common';
import {
  assertDistrictLeaderEligible,
  assertZonalLeaderEligible,
} from './cell-org-leader-eligibility.util';

describe('cell-org-leader-eligibility', () => {
  const churchId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const userId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  it('assertDistrictLeaderEligible rejects users without WSF_DISTRICT_MINISTER', async () => {
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    await expect(
      assertDistrictLeaderEligible(prisma as never, churchId, userId),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('assertZonalLeaderEligible rejects users without WSF_ZONAL_MINISTER', async () => {
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    await expect(
      assertZonalLeaderEligible(prisma as never, churchId, userId),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});