import { ForbiddenException } from '@nestjs/common';
import { WorkforceConnectService } from './workforce-connect.service';

describe('WorkforceConnectService access', () => {
  const prisma = { member: { findMany: jest.fn() } };
  const moduleAccess = {
    resolveContext: jest.fn(),
    resolveOversightUnitIds: jest.fn(),
    isChurchStaff: jest.fn().mockReturnValue(false),
  };
  const service = new WorkforceConnectService(
    prisma as never,
    moduleAccess as never,
    { send: jest.fn() } as never,
    { leaderUserIds: jest.fn() } as never,
  );

  it('keeps the calendar away from a unit admin in another role', async () => {
    moduleAccess.resolveContext.mockResolvedValue({
      userRoles: [],
      unitAdminUnitIds: ['choir'],
    });
    moduleAccess.resolveOversightUnitIds.mockResolvedValue({ workforceLeaderUnitIds: [] });
    await expect(service.calendar('user-b', 'church-a', '2026-08')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.member.findMany).not.toHaveBeenCalled();
  });

  it('keeps the calendar away from someone outside Elders Team leadership', async () => {
    moduleAccess.resolveContext.mockResolvedValue({ userRoles: [], unitAdminUnitIds: [] });
    moduleAccess.resolveOversightUnitIds.mockResolvedValue({ workforceLeaderUnitIds: [] });
    await expect(service.calendar('user-c', 'church-b', '2026-08')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.member.findMany).not.toHaveBeenCalled();
  });
});
