import { CellOrgSetupWizardService } from './cell-org-setup-wizard.service';

describe('CellOrgSetupWizardService publish', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const userId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const provinceId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  it('creates only the province org unit with cellProvinceId (unique per province)', async () => {
    const creates: Array<{ levelKey: string; cellProvinceId: string | null }> = [];
    const draft = {
      version: 2 as const,
      ladder: {
        levels: [
          { key: 'province' as const, label: 'Province', enabled: true },
          { key: 'district' as const, label: 'District', enabled: true },
          { key: 'zone' as const, label: 'Zone', enabled: true },
        ],
      },
      nodes: [
        {
          clientKey: 'p1',
          levelKey: 'province' as const,
          name: 'Hope',
          parentClientKey: null,
          cellProvinceId: provinceId,
          leaderUserId: userId,
        },
        {
          clientKey: 'd1',
          levelKey: 'district' as const,
          name: 'District 1',
          parentClientKey: 'p1',
          leaderUserId: userId,
        },
        {
          clientKey: 'z1',
          levelKey: 'zone' as const,
          name: 'Zone 1',
          parentClientKey: 'd1',
          leaderUserId: userId,
          branchIds: [] as string[],
        },
      ],
    };

    const prisma = {
      church: {
        findFirst: jest.fn().mockResolvedValue({
          settings: { ministryCellsOrgHierarchy: false },
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      cellOrgMigration: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'mig-1',
          snapshot: draft,
        }),
        updateMany: jest.fn(),
      },
      cellProvince: {
        findFirst: jest.fn().mockImplementation(({ where }: { where: { id?: string; leaderUserId?: string } }) => {
          if (where?.id === provinceId) return Promise.resolve({ id: provinceId });
          return Promise.resolve(null);
        }),
        count: jest.fn().mockResolvedValue(1),
        updateMany: jest.fn(),
        create: jest.fn(),
      },
      cellBranch: { updateMany: jest.fn() },
      cellOrgUnit: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      user: { count: jest.fn().mockResolvedValue(1) },
      cellOrgUnitAssistant: { createMany: jest.fn() },
      role: { findMany: jest.fn().mockResolvedValue([]), upsert: jest.fn() },
      userRole: { upsert: jest.fn(), deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      cellProvinceLeader: undefined,
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<void>) => {
        const tx = {
          cellOrgUnit: {
            count: jest.fn().mockResolvedValue(0),
            findMany: jest.fn().mockResolvedValue([]),
            deleteMany: jest.fn(),
            create: jest.fn(async ({ data }: { data: { levelKey: string; cellProvinceId: string | null } }) => {
              creates.push({ levelKey: data.levelKey, cellProvinceId: data.cellProvinceId });
            }),
          },
          cellProvince: prisma.cellProvince,
          cellBranch: prisma.cellBranch,
          cellOrgMigration: prisma.cellOrgMigration,
          cellOrgUnitAssistant: { deleteMany: jest.fn(), createMany: jest.fn() },
        };
        await fn(tx);
      }),
    };

    const access = {
      resolveRole: jest.fn().mockResolvedValue({ role: 'admin' }),
      assertModuleEnabled: jest.fn(),
    };
    const hierarchy = {
      setHierarchyEnabled: jest.fn(),
      getTree: jest.fn().mockResolvedValue({ enabled: true, units: [], ladder: draft.ladder }),
    };

    const svc = new CellOrgSetupWizardService(
      prisma as never,
      access as never,
      hierarchy as never,
      { append: jest.fn() } as never,
      { lookupPostcode: jest.fn() } as never,
    );

    await svc.publish(
      { userId, churchId: churchA, email: 'a@test' } as never,
      churchA,
    );

    expect(creates).toHaveLength(3);
    const provinceRows = creates.filter((c) => c.cellProvinceId === provinceId);
    expect(provinceRows).toHaveLength(1);
    expect(provinceRows[0]?.levelKey).toBe('PROVINCE');
    expect(creates.filter((c) => c.levelKey === 'DISTRICT').every((c) => c.cellProvinceId === null)).toBe(
      true,
    );
    expect(creates.filter((c) => c.levelKey === 'ZONE').every((c) => c.cellProvinceId === null)).toBe(true);
  });
});