import { releasedUserEmail } from './released-identity.util';
import { detachMemberAssignments } from './detach-member-assignments';

describe('detachMemberAssignments identity release (Option C)', () => {
  const memberUpdate = jest.fn();
  const userUpdate = jest.fn();
  const tx = {
    serviceUnitMember: { deleteMany: jest.fn().mockResolvedValue({}) },
    serviceUnitLeader: { deleteMany: jest.fn().mockResolvedValue({}) },
    serviceUnitPresence: { deleteMany: jest.fn().mockResolvedValue({}) },
    serviceUnitJoinRequest: { deleteMany: jest.fn().mockResolvedValue({}) },
    cellBranchMember: { deleteMany: jest.fn().mockResolvedValue({}) },
    youthGroupMember: { deleteMany: jest.fn().mockResolvedValue({}) },
    devotionalGroupMember: { deleteMany: jest.fn().mockResolvedValue({}) },
    mentorshipLink: { deleteMany: jest.fn().mockResolvedValue({}) },
    family: { updateMany: jest.fn().mockResolvedValue({}) },
    deptChildrenDutyRoster: {
      deleteMany: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({}),
    },
    cellBranch: { updateMany: jest.fn().mockResolvedValue({}) },
    cellLeadershipDeputy: { deleteMany: jest.fn().mockResolvedValue({}) },
    userRole: { deleteMany: jest.fn().mockResolvedValue({}) },
    user: { updateMany: userUpdate.mockResolvedValue({ count: 1 }) },
    memberContactPhone: { deleteMany: jest.fn().mockResolvedValue({}) },
    member: { update: memberUpdate.mockResolvedValue({}) },
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('clears member contact fields, unlinks userId, and rewrites user email on soft delete', async () => {
    const userId = 'user-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    await detachMemberAssignments(tx as never, 'church-a', 'member-1', userId);

    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: userId, churchId: 'church-a' },
      data: {
        isActive: false,
        email: releasedUserEmail(userId),
        phone: null,
        phoneNormalized: null,
      },
    });

    expect(memberUpdate).toHaveBeenCalledWith({
      where: { id: 'member-1' },
      data: expect.objectContaining({
        userId: null,
        email: null,
        workEmail: null,
        phone: null,
        deletedAt: expect.any(Date),
      }),
    });
  });
});