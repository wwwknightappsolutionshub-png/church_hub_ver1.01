import { BadRequestException } from '@nestjs/common';
import { CellOrgSetupWizardService } from './cell-org-setup-wizard.service';

describe('CellOrgSetupWizardService draft tenant refs', () => {
  const churchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const foreignUser = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

  const baseDraft = {
    version: 2 as const,
    ladder: {
      levels: [
        { key: 'zone' as const, label: 'Zone', enabled: true },
        { key: 'province' as const, label: 'Province', enabled: false },
        { key: 'district' as const, label: 'District', enabled: false },
      ],
    },
    nodes: [
      {
        clientKey: 'z1',
        levelKey: 'zone' as const,
        name: 'Zone 1',
        parentClientKey: null,
        leaderUserId: foreignUser,
        assistantUserIds: [] as string[],
        branchIds: [] as string[],
      },
    ],
  };

  function serviceFor(count: number) {
    const prisma = {
      user: { count: jest.fn().mockResolvedValue(count) },
      cellProvince: { count: jest.fn().mockResolvedValue(0) },
      cellBranch: { count: jest.fn().mockResolvedValue(0) },
    };
    const svc = new CellOrgSetupWizardService(
      prisma as never,
      {} as never,
      {} as never,
      { append: jest.fn() } as never,
      { lookupPostcode: jest.fn() } as never,
    );
    return { svc, prisma };
  }

  it('assertDraftTenantRefs rejects leaderUserId from another church', async () => {
    const { svc, prisma } = serviceFor(0);
    await expect(
      (svc as unknown as { assertDraftTenantRefs: (c: string, d: typeof baseDraft) => Promise<void> })
        .assertDraftTenantRefs(churchA, baseDraft),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.count).toHaveBeenCalledWith({
      where: { churchId: churchA, isActive: true, id: { in: [foreignUser] } },
    });
  });
});