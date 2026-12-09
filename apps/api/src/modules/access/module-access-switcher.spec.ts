import type { UserMemberContext } from './module-access.service';
import { ModuleAccessService } from './module-access.service';

describe('ModuleAccessService dashboard unit switcher', () => {
  const prisma = {
    youthGroupMember: { findFirst: jest.fn() },
    parentGuardianLink: { findFirst: jest.fn() },
    cellBranch: { findFirst: jest.fn() },
    cellLeadershipDeputy: { findMany: jest.fn() },
    userRole: { findMany: jest.fn() },
  };
  const workforceReportingAssignments = { reportingUnitIds: jest.fn().mockResolvedValue([]) };
  const service = new ModuleAccessService(prisma as never, workforceReportingAssignments as never);

  const baseCtx: UserMemberContext = {
    userId: 'u1',
    churchId: 'c1',
    memberId: 'm1',
    memberStatus: 'ACTIVE_MEMBER',
    userRoles: ['CELL_MINISTER'],
    memberRoles: [],
    unitMembershipIds: [],
    unitAdminUnitIds: [],
    unitDeputyUnitIds: [],
    unitLeaderUnitIds: [],
    establishmentLeaderUnitIds: [],
  };

  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('denies volunteers with no scoped switcher units (including WSF-only ministers)', async () => {
    jest.spyOn(service, 'resolveDashboardSwitcherUnitIds').mockResolvedValue([]);
    await expect(service.canUseDashboardUnitSwitcher(baseCtx)).resolves.toBe(false);
  });

  it('denies generic active members who can open Service Unit Hub but lead no units', async () => {
    const member: UserMemberContext = {
      ...baseCtx,
      userRoles: ['MEMBER'],
    };
    jest.spyOn(service, 'resolveDashboardSwitcherUnitIds').mockResolvedValue([]);
    await expect(service.canUseDashboardUnitSwitcher(member)).resolves.toBe(false);
  });

  it('allows volunteers when they have at least one switcher unit', async () => {
    jest.spyOn(service, 'resolveDashboardSwitcherUnitIds').mockResolvedValue(['unit-a']);
    await expect(service.canUseDashboardUnitSwitcher(baseCtx)).resolves.toBe(true);
  });
});