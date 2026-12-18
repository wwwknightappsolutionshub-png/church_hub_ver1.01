import { ForbiddenException } from '@nestjs/common';
import { CellOrgSetupWizardService } from './cell-org-setup-wizard.service';

describe('CellOrgSetupWizardService security', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  function build() {
    const prisma = {
      church: {
        findFirst: jest.fn().mockResolvedValue({
          settings: { ministryCellsOrgHierarchy: false },
        }),
        update: jest.fn(),
      },
      cellProvince: { findMany: jest.fn().mockResolvedValue([]) },
      cellBranch: { findMany: jest.fn().mockResolvedValue([]) },
      cellOrgMigration: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        updateMany: jest.fn(),
      },
      cellOrgUnit: { count: jest.fn() },
      $transaction: jest.fn(),
    };
    const access = {
      assertCanAccess: jest.fn().mockResolvedValue({ role: 'admin' }),
      assertModuleEnabled: jest.fn(),
      resolveRole: jest.fn(),
    };
    return {
      service: new CellOrgSetupWizardService(
        prisma as never,
        access as never,
        { setHierarchyEnabled: jest.fn(), getTree: jest.fn() } as never,
        { append: jest.fn() } as never,
        { lookupPostcode: jest.fn() } as never,
      ),
      access,
      prisma,
    };
  }

  const user = { userId: 'u1', churchId: churchA, email: 'a@test' } as never;

  const minimalDraft = {
    version: 2 as const,
    ladder: {
      levels: [
        { key: 'province' as const, label: 'Province', enabled: true },
        { key: 'district' as const, label: 'District', enabled: false },
        { key: 'zone' as const, label: 'Zone', enabled: false },
      ],
    },
    nodes: [
      {
        clientKey: 'p1',
        levelKey: 'province' as const,
        name: 'North',
        parentClientKey: null,
        cellProvinceId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        leaderUserId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      },
    ],
  };

  it('saveDraft rejects WSF lead pastor (configurator only)', async () => {
    const { service, access } = build();
    access.resolveRole.mockResolvedValue({
      role: 'wsfLeadPastor',
      leaderProvinceId: null,
      leaderOrgUnitId: null,
      scopedZoneOrgUnitIds: [],
      orgHierarchyEnabled: false,
    });
    await expect(service.saveDraft(user, churchA, minimalDraft)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('publish rejects provincial leader', async () => {
    const { service, access } = build();
    access.resolveRole.mockResolvedValue({
      role: 'provincialLeader',
      leaderProvinceId: 'prov-1',
      leaderOrgUnitId: null,
      scopedZoneOrgUnitIds: [],
      orgHierarchyEnabled: false,
    });
    await expect(service.publish(user, churchA)).rejects.toBeInstanceOf(ForbiddenException);
  });
});