import { MemberRoleType } from '@prisma/client';
import {
  clearStaffLeadershipAssignments,
  offboardChurchStaffInTransaction,
  stripMemberLeadershipRoles,
} from './offboard-church-staff';

describe('stripMemberLeadershipRoles', () => {
  it('removes LEADER, ADMIN, PASTOR only', () => {
    const roles: MemberRoleType[] = ['YOUTH', 'LEADER', 'ADMIN', 'PASTOR', 'DRIVER'];
    expect(stripMemberLeadershipRoles(roles)).toEqual(['YOUTH', 'DRIVER']);
  });
});

describe('clearStaffLeadershipAssignments', () => {
  it('clears unit, cell, and workforce rows for member and user', async () => {
    const tx = {
      serviceUnitMember: { deleteMany: jest.fn(async () => ({ count: 1 })) },
      serviceUnitLeader: { deleteMany: jest.fn(async () => ({ count: 1 })) },
      serviceUnitPresence: { deleteMany: jest.fn(async () => ({ count: 0 })) },
      serviceUnitJoinRequest: { deleteMany: jest.fn(async () => ({ count: 0 })) },
      cellBranchMember: { deleteMany: jest.fn(async () => ({ count: 0 })) },
      youthGroupMember: { deleteMany: jest.fn(async () => ({ count: 0 })) },
      devotionalGroupMember: { deleteMany: jest.fn(async () => ({ count: 0 })) },
      mentorshipLink: { deleteMany: jest.fn(async () => ({ count: 0 })) },
      family: { updateMany: jest.fn(async () => ({ count: 0 })) },
      deptChildrenDutyRoster: {
        deleteMany: jest.fn(async () => ({ count: 0 })),
        updateMany: jest.fn(async () => ({ count: 0 })),
      },
      cellBranch: { updateMany: jest.fn(async () => ({ count: 0 })) },
      cellLeadershipDeputy: { deleteMany: jest.fn(async () => ({ count: 0 })) },
      cellOrgUnit: { updateMany: jest.fn(async () => ({ count: 0 })) },
      cellOrgUnitAssistant: { deleteMany: jest.fn(async () => ({ count: 0 })) },
      workforceReportingAssignment: { deleteMany: jest.fn(async () => ({ count: 0 })) },
    };

    await clearStaffLeadershipAssignments(tx as never, 'church-1', 'member-1', 'user-1');

    expect(tx.serviceUnitMember.deleteMany).toHaveBeenCalled();
    expect(tx.serviceUnitLeader.deleteMany).toHaveBeenCalled();
    expect(tx.cellOrgUnit.updateMany).toHaveBeenCalledWith({
      where: { churchId: 'church-1', leaderUserId: 'user-1' },
      data: { leaderUserId: null },
    });
  });
});

describe('offboardChurchStaffInTransaction', () => {
  it('unlinks member, strips leadership roles, and clears user roles', async () => {
    const tx = {
      user: {
        findFirst: jest.fn(async () => ({
          id: 'user-1',
          member: { id: 'member-1', roles: ['LEADER', 'ADULT'] as MemberRoleType[], deletedAt: null },
        })),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      cellProvince: { findMany: jest.fn(async () => []) },
      serviceUnitMember: { deleteMany: jest.fn(async () => ({})) },
      serviceUnitLeader: { deleteMany: jest.fn(async () => ({})) },
      serviceUnitPresence: { deleteMany: jest.fn(async () => ({})) },
      serviceUnitJoinRequest: { deleteMany: jest.fn(async () => ({})) },
      cellBranchMember: { deleteMany: jest.fn(async () => ({})) },
      youthGroupMember: { deleteMany: jest.fn(async () => ({})) },
      devotionalGroupMember: { deleteMany: jest.fn(async () => ({})) },
      mentorshipLink: { deleteMany: jest.fn(async () => ({})) },
      family: { updateMany: jest.fn(async () => ({})) },
      deptChildrenDutyRoster: {
        deleteMany: jest.fn(async () => ({})),
        updateMany: jest.fn(async () => ({})),
      },
      cellBranch: { updateMany: jest.fn(async () => ({})) },
      cellLeadershipDeputy: { deleteMany: jest.fn(async () => ({})) },
      cellOrgUnit: { updateMany: jest.fn(async () => ({})) },
      cellOrgUnitAssistant: { deleteMany: jest.fn(async () => ({})) },
      workforceReportingAssignment: { deleteMany: jest.fn(async () => ({})) },
      member: {
        update: jest.fn(async () => ({})),
        updateMany: jest.fn(async () => ({})),
      },
      userRole: { deleteMany: jest.fn(async () => ({})) },
      refreshToken: { updateMany: jest.fn(async () => ({ count: 1 })) },
    };

    const result = await offboardChurchStaffInTransaction(tx as never, {
      churchId: 'church-1',
      userId: 'user-1',
      actorUserId: 'actor-1',
      deleteUser: false,
    });

    expect(result.memberId).toBe('member-1');
    expect(tx.member.update).toHaveBeenCalledWith({
      where: { id: 'member-1', churchId: 'church-1' },
      data: {
        userId: null,
        roles: { set: ['ADULT'] },
      },
    });
    expect(tx.userRole.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'user-1', churchId: 'church-1' },
      data: { isActive: false },
    });
    expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });
});