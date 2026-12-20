import { ServiceUnitsService } from './service-units.service';

describe('ServiceUnitsService roster search', () => {
  const churchId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const unitId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const userId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  function build() {
    const prisma = {
      serviceUnitMember: {
        findMany: jest.fn().mockResolvedValue([{ memberId: 'already-in-unit' }]),
      },
      member: {
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'm-new',
            firstName: 'Daniel',
            lastName: 'Adebayo',
            email: 'daniel@test.com',
            workEmail: null,
          },
        ]),
      },
    };
    const service = Object.create(ServiceUnitsService.prototype) as ServiceUnitsService;
    (service as unknown as { prisma: typeof prisma }).prisma = prisma;
    (service as unknown as { getUnit: jest.Mock }).getUnit = jest.fn().mockResolvedValue({ id: unitId });
    const moduleAccess = {
      canAssignUnitAdmin: jest.fn().mockReturnValue(true),
    };
    (service as unknown as { requireUnitManager: jest.Mock }).requireUnitManager = jest
      .fn()
      .mockResolvedValue({});
    (service as unknown as { moduleAccess: typeof moduleAccess }).moduleAccess = moduleAccess;
    return { service, prisma, moduleAccess };
  }

  it('returns no rows until query is at least 3 characters', async () => {
    const { service, prisma } = build();
    const rows = await service.searchUnitRosterMembers(userId, churchId, unitId, { q: 'da' });
    expect(rows).toEqual([]);
    expect(prisma.member.findMany).not.toHaveBeenCalled();
  });

  it('scopes search to church and excludes members already on the unit', async () => {
    const { service, prisma } = build();
    prisma.member.findMany.mockResolvedValue([
      {
        id: 'already-in-unit',
        firstName: 'In',
        lastName: 'Unit',
        email: null,
        workEmail: null,
      },
      {
        id: 'm-new',
        firstName: 'Daniel',
        lastName: 'Adebayo',
        email: 'daniel@test.com',
        workEmail: null,
      },
    ]);
    const rows = await service.searchUnitRosterMembers(userId, churchId, unitId, { q: 'dan' });
    expect(prisma.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ churchId }),
      }),
    );
    expect(rows.map((r) => r.id)).toEqual(['m-new']);
    expect(rows[0]).toMatchObject({ email: 'daniel@test.com', hasEmail: true });
  });

  it('blocks unit admin name browse (email fragment search only)', async () => {
    const { service, prisma, moduleAccess } = build();
    moduleAccess.canAssignUnitAdmin.mockReturnValue(false);
    const byName = await service.searchUnitRosterMembers(userId, churchId, unitId, { q: 'dan' });
    expect(byName).toEqual([]);
    expect(prisma.member.findMany).not.toHaveBeenCalled();

    prisma.member.findMany.mockResolvedValue([
      {
        id: 'm-new',
        firstName: 'Daniel',
        lastName: 'Adebayo',
        email: 'daniel@test.com',
        workEmail: null,
      },
    ]);
    const byEmail = await service.searchUnitRosterMembers(userId, churchId, unitId, {
      q: 'daniel@test.com',
    });
    expect(prisma.member.findMany).toHaveBeenCalled();
    expect(byEmail[0]).toEqual({
      id: 'm-new',
      firstName: 'Daniel',
      lastName: 'Adebayo',
      hasEmail: true,
    });
    expect(JSON.stringify(byEmail)).not.toContain('daniel@test.com');
  });

  it('includeMemberId hydrate does not leak email to unit admins', async () => {
    const { service, prisma, moduleAccess } = build();
    moduleAccess.canAssignUnitAdmin.mockReturnValue(false);
    prisma.member.findFirst.mockResolvedValue({
      id: 'm-pick',
      firstName: 'Olawale',
      lastName: 'Olofintunde',
      email: 'secret@example.com',
      workEmail: null,
    });
    const rows = await service.searchUnitRosterMembers(userId, churchId, unitId, {
      includeMemberId: 'm-pick',
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].hasEmail).toBe(true);
    expect(JSON.stringify(rows)).not.toContain('secret@example.com');
  });
});