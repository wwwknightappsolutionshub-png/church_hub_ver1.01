import { syncWsfOrgMinisterRolesForUser } from './cell-org-minister-role.util';

describe('syncWsfOrgMinisterRolesForUser', () => {
  it('grants WSF_PROVINCIAL_MINISTER when user leads a province', async () => {
    const prisma = {
      cellProvince: {
        findFirst: jest.fn().mockResolvedValue({ id: 'prov-1' }),
      },
      cellOrgUnit: { findMany: jest.fn().mockResolvedValue([]) },
      role: {
        upsert: jest.fn().mockResolvedValue({ id: 'role-prov' }),
        findMany: jest.fn().mockResolvedValue([
          { id: 'role-prov', name: 'WSF_PROVINCIAL_MINISTER' },
          { id: 'role-dist', name: 'WSF_DISTRICT_MINISTER' },
          { id: 'role-zone', name: 'WSF_ZONAL_MINISTER' },
        ]),
      },
      userRole: {
        upsert: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      refreshToken: { updateMany: jest.fn() },
    };

    const result = await syncWsfOrgMinisterRolesForUser(
      prisma as never,
      'church-1',
      'user-1',
    );
    expect(result.granted).toEqual(['WSF_PROVINCIAL_MINISTER']);
    expect(prisma.userRole.upsert).toHaveBeenCalled();
  });
});