import { HttpException } from '@nestjs/common';
import { CONTACT_IDENTITY_EXISTS_MESSAGE } from '@church-hub/shared-types';
import { OutreachService } from './outreach.service';

describe('Outreach public contact check (enumeration hardening)', () => {
  const prisma = {
    outreachEvangelistQr: { findFirst: jest.fn() },
    member: { findFirst: jest.fn() },
    user: { findFirst: jest.fn() },
  };
  const contactIdentity = {
    findConflicts: jest.fn(),
  };
  const contactProbes = {
    guardPublicContactProbe: jest.fn(),
    recordProbe: jest.fn(),
  };

  const service = new OutreachService(
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    contactIdentity as never,
    contactProbes as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(service, 'resolveQrCode').mockResolvedValue({
      churchId: 'church-a',
      code: 'qr-1',
    } as never);
  });

  it('does not expose a separate exists flag', async () => {
    contactIdentity.findConflicts.mockResolvedValue([{ kind: 'email' }]);
    const result = await service.checkRegisterContact('qr-1', 'taken@example.com');
    expect(result).toEqual({
      available: false,
      message: CONTACT_IDENTITY_EXISTS_MESSAGE,
    });
    expect(result).not.toHaveProperty('exists');
  });

  it('blocks probe when guard rejects abusive IP', async () => {
    contactProbes.guardPublicContactProbe.mockRejectedValue(
      new HttpException('Too many contact checks. Please try again later.', 429),
    );
    await expect(
      service.checkRegisterContact('qr-1', 'probe@example.com', undefined, {
        ipAddress: '203.0.113.50',
      }),
    ).rejects.toBeInstanceOf(HttpException);
    expect(contactIdentity.findConflicts).not.toHaveBeenCalled();
  });
});