import { BadRequestException } from '@nestjs/common';
import { CellOrgSetupWizardService } from './cell-org-setup-wizard.service';

describe('CellOrgSetupWizardService draft structure', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const userId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const provinceId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  function build() {
    const prisma = {
      church: {
        findFirst: jest.fn().mockResolvedValue({
          settings: { ministryCellsOrgHierarchy: false },
        }),
        update: jest.fn(),
      },
      cellProvince: { count: jest.fn().mockResolvedValue(1) },
      cellBranch: { count: jest.fn().mockResolvedValue(0) },
      user: { count: jest.fn().mockResolvedValue(1) },
      cellOrgMigration: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'm1' }),
        updateMany: jest.fn(),
      },
    };
    const access = {
      assertCanAccess: jest.fn(),
      assertModuleEnabled: jest.fn(),
      resolveRole: jest.fn().mockResolvedValue({
        role: 'admin',
        leaderProvinceId: null,
        leaderOrgUnitId: null,
        scopedZoneOrgUnitIds: [],
        orgHierarchyEnabled: false,
      }),
    };
    return {
      service: new CellOrgSetupWizardService(
        prisma as never,
        access as never,
        { setHierarchyEnabled: jest.fn(), getTree: jest.fn() } as never,
        { append: jest.fn() } as never,
        { lookupPostcode: jest.fn() } as never,
      ),
    };
  }

  const user = { userId, churchId: churchA, email: 'a@test' } as never;

  it('saveDraft rejects zone parented directly under province when district is enabled', async () => {
    const { service } = build();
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
          name: 'P',
          parentClientKey: null,
          cellProvinceId: provinceId,
          leaderUserId: userId,
        },
        {
          clientKey: 'd1',
          levelKey: 'district' as const,
          name: 'D',
          parentClientKey: 'p1',
        },
        {
          clientKey: 'z1',
          levelKey: 'zone' as const,
          name: 'Z',
          parentClientKey: 'p1',
          branchIds: [] as string[],
        },
      ],
    };

    await expect(service.saveDraft(user, churchA, draft)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});