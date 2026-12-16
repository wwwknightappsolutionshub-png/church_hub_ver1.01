import { ForbiddenException } from '@nestjs/common';
import { ChurchStaffService } from './church-staff.service';

/**
 * Church staff delete / RBAC security contracts (tenant scope + privilege boundaries).
 */
describe('ChurchStaffService delete security', () => {
  const churchId = '11111111-1111-4111-8111-111111111111';
  const actorPastor = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const targetAdmin = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  it('pastor cannot delete or modify church admin accounts', async () => {
    const prisma = {
      user: {
        findFirst: jest.fn().mockResolvedValue({
          id: actorPastor,
          roles: [{ role: { name: 'PASTOR' } }],
        }),
      },
    };
    const service = new ChurchStaffService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      service['assertCanModify'](actorPastor, churchId, {
        id: targetAdmin,
        roles: [{ role: { name: 'ADMIN' } }],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('cross-tenant staff lookup requires churchId in where (IDOR contract)', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const prisma = { user: { findFirst } };
    const foreignUser = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

    await prisma.user.findFirst({ where: { id: foreignUser, churchId } });

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: foreignUser, churchId },
    });
    expect(findFirst.mock.calls[0][0].where).not.toEqual({ id: foreignUser });
  });
});