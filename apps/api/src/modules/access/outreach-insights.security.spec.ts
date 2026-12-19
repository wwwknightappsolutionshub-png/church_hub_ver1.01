import { ForbiddenException } from '@nestjs/common';
import { ModuleAccessService } from './module-access.service';

describe('Outreach manager insights access', () => {
  const churchId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const userId = 'user-1';

  function serviceWithContext(ctx: object | null) {
    const workforce = { reportingUnitIds: jest.fn().mockResolvedValue([]) };
    const svc = new ModuleAccessService({} as never, workforce as never, {} as never);
    jest.spyOn(svc, 'resolveContext').mockResolvedValue(ctx as never);
    return svc;
  }

  it('denies generic adult members', async () => {
    const svc = serviceWithContext({
      userId,
      churchId,
      memberId: 'm1',
      memberStatus: 'ACTIVE',
      userRoles: ['MEMBER'],
      memberRoles: ['ADULT'],
      unitMembershipIds: [],
      unitAdminUnitIds: [],
      unitDeputyUnitIds: [],
      unitLeaderUnitIds: [],
      establishmentLeaderUnitIds: [],
    });
    jest.spyOn(svc, 'resolveEstablishmentAccess').mockResolvedValue({
      mode: 'none',
      canCreate: false,
      canAssign: false,
      canMutate: false,
      canViewUnassigned: false,
      canArchive: false,
      canRequestArchive: false,
      canAssignWsf: false,
      wsfBranchIds: [],
    });
    jest.spyOn(svc, 'resolveOversightUnitIds').mockResolvedValue({
      workforceLeaderUnitIds: [],
      otherServiceUnitIds: [],
    });
    await expect(svc.assertOutreachManagerInsights(userId, churchId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});