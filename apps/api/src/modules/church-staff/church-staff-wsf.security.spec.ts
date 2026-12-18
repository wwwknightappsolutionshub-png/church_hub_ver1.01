import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ChurchStaffService } from './church-staff.service';

describe('ChurchStaffService WSF secretary assignment security', () => {
  const churchA = '11111111-1111-4111-8111-111111111111';
  const churchB = '22222222-2222-4222-8222-222222222222';
  const adminA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const targetMember = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  function serviceWith(prisma: object) {
    const securityAudit = { append: jest.fn().mockResolvedValue(undefined) };
    const auth = { revokeRefreshTokensForUser: jest.fn() };
    return {
      service: new ChurchStaffService(
        prisma as never,
        {} as never,
        auth as never,
        {} as never,
        {} as never,
        securityAudit as never,
        {} as never,
      ),
      securityAudit,
      auth,
    };
  }

  it('rejects cross-tenant userId (churchId must match in lookup)', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const { service } = serviceWith({ user: { findFirst } });

    await expect(
      service.assignWsfSecretary(churchA, adminA, targetMember),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: targetMember, churchId: churchA, isActive: true },
      }),
    );
  });

  it('rejects self-assignment via wsf-secretary endpoint', async () => {
    const { service } = serviceWith({ user: { findFirst: jest.fn() } });

    await expect(service.assignWsfSecretary(churchA, adminA, adminA)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects a second WSF Secretary when slot is filled', async () => {
    const findFirst = jest
      .fn()
      .mockResolvedValueOnce({
        id: targetMember,
        roles: [{ role: { name: 'MEMBER' } }],
      })
      .mockResolvedValueOnce({ id: 'existing-wsf' });
    const { service } = serviceWith({ user: { findFirst } });

    await expect(
      service.assignWsfSecretary(churchA, adminA, targetMember),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects granting WSF to platform admin targets', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: targetMember,
      roles: [{ role: { name: 'PLATFORM_ADMIN' } }],
    });
    const { service } = serviceWith({ user: { findFirst } });

    await expect(
      service.assignWsfSecretary(churchA, adminA, targetMember),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(findFirst.mock.calls[0][0].where.churchId).toBe(churchA);
    expect(findFirst.mock.calls[0][0].where.churchId).not.toBe(churchB);
  });
});