import { ForbiddenException } from '@nestjs/common';
import { ChurchStaffService } from './church-staff.service';

describe('ChurchStaffService WSF admin provincial invite', () => {
  const churchId = '11111111-1111-4111-8111-111111111111';
  const wsfAdminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  function serviceFor(actorRoles: string[]) {
    const prisma = {
      user: {
        findFirst: jest.fn().mockResolvedValue({
          id: wsfAdminId,
          roles: actorRoles.map((name) => ({ role: { name } })),
        }),
      },
    };
    return new ChurchStaffService(
      prisma as never,
      {} as never,
      { revokeRefreshTokensForUser: jest.fn() } as never,
      {} as never,
      {} as never,
      { append: jest.fn() } as never,
      {} as never,
    );
  }

  const callAssertCanCreate = (
    service: ChurchStaffService,
    roles: string[],
  ) =>
    (
      service as unknown as {
        assertCanCreate: (a: string, c: string, r: string[]) => Promise<void>;
      }
    ).assertCanCreate.call(service, wsfAdminId, churchId, roles);

  it('allows WSF_ADMIN to create staff with only WSF_PROVINCIAL_MINISTER', async () => {
    const service = serviceFor(['WSF_ADMIN']);
    await expect(callAssertCanCreate(service, ['WSF_PROVINCIAL_MINISTER'])).resolves.toBeUndefined();
  });

  it('rejects WSF_ADMIN creating pastor accounts', async () => {
    const service = serviceFor(['WSF_ADMIN']);
    await expect(callAssertCanCreate(service, ['PASTOR'])).rejects.toBeInstanceOf(ForbiddenException);
  });
});