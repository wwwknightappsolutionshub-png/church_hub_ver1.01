import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { WorkforceConnectService } from './workforce-connect.service';

describe('WorkforceConnectService access', () => {
  const prisma = {
    member: { findMany: jest.fn() },
    serviceUnitMeeting: { findMany: jest.fn(), create: jest.fn() },
  };
  const moduleAccess = {
    resolveContext: jest.fn(),
    resolveOversightUnitIds: jest.fn(),
    isChurchStaff: jest.fn().mockReturnValue(false),
  };
  const reportingAssignments = {
    assignedUnitsForMember: jest.fn().mockResolvedValue([{ id: 'unit-a', name: 'Music' }]),
  };
  const service = new WorkforceConnectService(
    prisma as never,
    moduleAccess as never,
    { send: jest.fn() } as never,
    { leaderUserIds: jest.fn(), notifyLeaders: jest.fn() } as never,
    reportingAssignments as never,
  );

  it('keeps the calendar away from a unit admin in another role', async () => {
    moduleAccess.resolveContext.mockResolvedValue({
      memberId: 'member-b',
      userRoles: [],
      unitAdminUnitIds: ['choir'],
    });
    moduleAccess.resolveOversightUnitIds.mockResolvedValue({ workforceLeaderUnitIds: [] });
    await expect(service.calendar('user-b', 'church-a', '2026-08')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.member.findMany).not.toHaveBeenCalled();
  });

  it('keeps the calendar away from someone outside Elders Team leadership', async () => {
    moduleAccess.resolveContext.mockResolvedValue({ memberId: 'member-c', userRoles: [], unitAdminUnitIds: [] });
    moduleAccess.resolveOversightUnitIds.mockResolvedValue({ workforceLeaderUnitIds: [] });
    await expect(service.calendar('user-c', 'church-b', '2026-08')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.member.findMany).not.toHaveBeenCalled();
  });

  it('rejects creating a meeting for a unit outside reporting assignments', async () => {
    moduleAccess.resolveContext.mockResolvedValue({ memberId: 'member-a', userRoles: [], unitAdminUnitIds: [] });
    moduleAccess.resolveOversightUnitIds.mockResolvedValue({ workforceLeaderUnitIds: ['wf-1'] });
    reportingAssignments.assignedUnitsForMember.mockResolvedValue([{ id: 'unit-a', name: 'Music' }]);
    await expect(
      service.createMeeting('user-a', 'church-a', {
        serviceUnitId: '00000000-0000-4000-8000-0000000000bb',
        title: 'Prayer',
        startsAt: new Date().toISOString(),
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.serviceUnitMeeting.create).not.toHaveBeenCalled();
  });
});
