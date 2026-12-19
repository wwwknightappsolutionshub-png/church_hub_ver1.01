import { BadRequestException } from '@nestjs/common';
import { PlatformProvisioningService } from './platform-provisioning.service';

describe('PlatformProvisioningService.provisionTenantStaff', () => {
  const service = new PlatformProvisioningService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  it('rejects identical admin and pastor emails before provisioning', async () => {
    await expect(
      service.provisionTenantStaff({
        churchId: 'c1',
        churchName: 'Test',
        churchSlug: 'test',
        settings: {},
        adminEmail: 'lead@church.test',
        pastorEmail: 'LEAD@church.test',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});