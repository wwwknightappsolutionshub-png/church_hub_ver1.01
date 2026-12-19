import { MinistryCellsAccessService } from './ministry-cells-access.service';
import { isMinistryCellsHubLeader, isMinistryCellsHubManager } from './cell-hub-scope.util';

describe('MinistryCellsAccessService WSF operations roles', () => {
  const churchId = 'church-wsf';

  function serviceForRoles(roleNames: string[]) {
    const prisma = {
      church: {
        findUnique: jest.fn().mockResolvedValue({
          settings: { ministryCellsOrgHierarchy: true },
        }),
      },
      userRole: {
        findMany: jest.fn().mockResolvedValue(
          roleNames.map((name) => ({ role: { name } })),
        ),
      },
      cellOrgUnit: { findFirst: jest.fn().mockResolvedValue(null) },
      cellOrgUnitAssistant: { findFirst: jest.fn().mockResolvedValue(null) },
      cellProvince: { findFirst: jest.fn().mockResolvedValue(null) },
      cellBranch: { findFirst: jest.fn().mockResolvedValue(null) },
      cellLeadershipDeputy: { findMany: jest.fn().mockResolvedValue([]) },
      user: {
        findFirst: jest.fn().mockResolvedValue({ id: 'u1' }),
      },
    };
    return new MinistryCellsAccessService(prisma as never);
  }

  it('resolves WSF_ADMIN as wsfAdmin with full hub scope', async () => {
    const service = serviceForRoles(['WSF_ADMIN']);
    const ctx = await service.resolveRole(
      { userId: 'u1', churchId, roles: ['WSF_ADMIN'] } as never,
      churchId,
    );
    expect(ctx.role).toBe('wsfAdmin');
    expect(isMinistryCellsHubManager(ctx)).toBe(true);
    expect(isMinistryCellsHubLeader(ctx)).toBe(true);
    await expect(
      service.assertCanAccess({ userId: 'u1', churchId, roles: ['WSF_ADMIN'] } as never, churchId),
    ).resolves.toMatchObject({ role: 'wsfAdmin' });
  });

  it('prefers WSF_LEAD_PASTOR over WSF_ADMIN when both assigned', async () => {
    const service = serviceForRoles(['WSF_LEAD_PASTOR', 'WSF_ADMIN']);
    const ctx = await service.resolveRole(
      { userId: 'u2', churchId, roles: ['WSF_LEAD_PASTOR', 'WSF_ADMIN'] } as never,
      churchId,
    );
    expect(ctx.role).toBe('wsfLeadPastor');
  });
});