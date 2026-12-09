import { detachMemberAssignments } from './detach-member-assignments';

describe('detachMemberAssignments', () => {
  it('clears units, cells, member roles, and staff access for a linked user', async () => {
    const calls: string[] = [];
    const tx = {
      memberContactPhone: { deleteMany: jest.fn(async () => calls.push('contactPhones')) },
      serviceUnitMember: { deleteMany: jest.fn(async () => calls.push('unitMember')) },
      serviceUnitLeader: { deleteMany: jest.fn(async () => calls.push('unitLeader')) },
      serviceUnitPresence: { deleteMany: jest.fn(async () => calls.push('unitPresence')) },
      serviceUnitJoinRequest: { deleteMany: jest.fn(async () => calls.push('joinRequest')) },
      mentorshipLink: { deleteMany: jest.fn(async () => calls.push('mentorship')) },
      family: { updateMany: jest.fn(async () => calls.push('familyHead')) },
      cellBranchMember: { deleteMany: jest.fn(async () => calls.push('cellMember')) },
      youthGroupMember: { deleteMany: jest.fn(async () => calls.push('youth')) },
      devotionalGroupMember: { deleteMany: jest.fn(async () => calls.push('devotional')) },
      deptChildrenDutyRoster: {
        deleteMany: jest.fn(async () => calls.push('rosterDelete')),
        updateMany: jest.fn(async () => calls.push('rosterAssistant')),
      },
      cellBranch: { updateMany: jest.fn(async () => calls.push('branchLeader')) },
      cellLeadershipDeputy: { deleteMany: jest.fn(async () => calls.push('deputy')) },
      userRole: { deleteMany: jest.fn(async () => calls.push('userRole')) },
      user: { updateMany: jest.fn(async () => calls.push('userDeactivate')) },
      member: {
        update: jest.fn(async () => {
          calls.push('memberSoftDelete');
          return {};
        }),
      },
    };

    await detachMemberAssignments(tx as never, 'church-1', 'member-1', 'user-1');

    expect(calls).toContain('unitLeader');
    expect(calls).toContain('userRole');
    expect(calls).toContain('memberSoftDelete');
    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'user-1', churchId: 'church-1' },
      data: { isActive: false },
    });
    expect(tx.member.update).toHaveBeenCalledWith({
      where: { id: 'member-1' },
      data: { deletedAt: expect.any(Date), roles: { set: [] } },
    });
  });
});