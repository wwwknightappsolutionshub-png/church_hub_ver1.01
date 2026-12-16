import { BadRequestException } from '@nestjs/common';
import { MembershipService } from './membership.service';

describe('MembershipService member contact lookup (IDOR contract)', () => {
  const churchId = '11111111-1111-4111-8111-111111111111';
  const pastor = { userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', churchId, roles: ['PASTOR'] };

  const prisma = {
    member: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const securityAudit = { append: jest.fn() };
  const contactIdentity = { findConflicts: jest.fn().mockResolvedValue([]) };

  const service = new MembershipService(
    prisma as never,
    {} as never,
    {} as never,
    securityAudit as never,
    {} as never,
    {} as never,
    contactIdentity as never,
    {} as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('scopes member lookup by churchId', async () => {
    await service.lookupMemberByContact(pastor as never, churchId, { email: 'a@b.co' });
    expect(prisma.member.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ churchId, deletedAt: null }),
      }),
    );
  });

  it('requires email or phone', async () => {
    await expect(
      service.lookupMemberByContact(pastor as never, churchId, {}),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});