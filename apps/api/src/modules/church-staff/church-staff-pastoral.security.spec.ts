import { BadRequestException } from '@nestjs/common';
import { ChurchStaffService } from './church-staff.service';

describe('ChurchStaffService pastoral privilege boundaries', () => {
  const churchId = '11111111-1111-4111-8111-111111111111';

  const service = new ChurchStaffService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  it('rejects PASTOR+ADMIN bundle on church staff APIs', () => {
    expect(() =>
      service['assertNoChurchGrantedPastorAdminBundle'](['PASTOR', 'ADMIN', 'ADULT']),
    ).toThrow(BadRequestException);
  });

  it('rejects PASTOR role via pastoral-officers (lead pastor is platform-only)', async () => {
    const prisma = {
      user: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'admin',
          roles: [{ role: { name: 'ADMIN' } }],
        }),
      },
    };
    const adminService = new ChurchStaffService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      adminService.createPastoralOfficer(churchId, 'admin', {
        email: 'co@church.test',
        firstName: 'Co',
        lastName: 'Pastor',
        role: 'PASTOR',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});