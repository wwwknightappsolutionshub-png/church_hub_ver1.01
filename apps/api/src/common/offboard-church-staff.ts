import { MemberRoleType, Prisma } from '@prisma/client';
import { reassignCellProvincesFromUser, type ProvinceLeaderReassignment } from './reassign-cell-provinces-from-user';

const MEMBER_LEADERSHIP_ROLES = new Set<MemberRoleType>(['LEADER', 'ADMIN', 'PASTOR']);

export function stripMemberLeadershipRoles(roles: MemberRoleType[]): MemberRoleType[] {
  return roles.filter((r) => !MEMBER_LEADERSHIP_ROLES.has(r));
}

/**
 * Remove leadership and staff-style roster slots for a linked member.
 * Does not soft-delete the member or wipe contact fields (congregant-only).
 */
export async function clearStaffLeadershipAssignments(
  tx: Prisma.TransactionClient,
  churchId: string,
  memberId: string,
  userId: string,
) {
  await tx.serviceUnitMember.deleteMany({
    where: { memberId, serviceUnit: { churchId } },
  });
  await tx.serviceUnitLeader.deleteMany({
    where: { memberId, serviceUnit: { churchId } },
  });
  await tx.serviceUnitPresence.deleteMany({
    where: { memberId, serviceUnit: { churchId } },
  });
  await tx.serviceUnitJoinRequest.deleteMany({
    where: { memberId, churchId },
  });
  await tx.cellBranchMember.deleteMany({ where: { memberId, churchId } });
  await tx.youthGroupMember.deleteMany({
    where: { memberId, youthGroup: { churchId } },
  });
  await tx.devotionalGroupMember.deleteMany({
    where: { memberId, group: { churchId } },
  });
  await tx.mentorshipLink.deleteMany({
    where: {
      churchId,
      OR: [{ mentorMemberId: memberId }, { menteeMemberId: memberId }],
    },
  });

  await tx.family.updateMany({
    where: { churchId, headMemberId: memberId },
    data: { headMemberId: null },
  });

  await tx.deptChildrenDutyRoster.deleteMany({ where: { churchId, teacherMemberId: memberId } });
  await tx.deptChildrenDutyRoster.updateMany({
    where: { churchId, assistantMemberId: memberId },
    data: { assistantMemberId: null },
  });

  await tx.cellBranch.updateMany({
    where: { churchId, leaderUserId: userId },
    data: { leaderUserId: null },
  });
  await tx.cellLeadershipDeputy.deleteMany({ where: { churchId, userId } });
  await tx.cellOrgUnit.updateMany({
    where: { churchId, leaderUserId: userId },
    data: { leaderUserId: null },
  });
  await tx.cellOrgUnitAssistant.deleteMany({
    where: { churchId, userId },
  });
  await tx.workforceReportingAssignment.deleteMany({
    where: { churchId, memberId },
  });
}

export type OffboardChurchStaffInTxInput = {
  churchId: string;
  userId: string;
  actorUserId: string;
  /** When false, keeps the user row (deactivate path). */
  deleteUser: boolean;
};

export type OffboardChurchStaffInTxResult = {
  memberId: string | null;
  provinceReassignments: ProvinceLeaderReassignment[];
};

/**
 * Full staff offboard inside an existing transaction: leadership cleared, RBAC removed,
 * member unlinked but kept active as a congregant.
 */
export async function offboardChurchStaffInTransaction(
  tx: Prisma.TransactionClient,
  input: OffboardChurchStaffInTxInput,
): Promise<OffboardChurchStaffInTxResult> {
  const { churchId, userId, actorUserId, deleteUser } = input;

  const user = await tx.user.findFirst({
    where: { id: userId, churchId },
    select: {
      id: true,
      member: { select: { id: true, roles: true, deletedAt: true } },
    },
  });
  if (!user) {
    throw new Error(`offboardChurchStaffInTransaction: user ${userId} not found in church ${churchId}`);
  }

  const provinceReassignments = await reassignCellProvincesFromUser(
    tx,
    churchId,
    userId,
    actorUserId,
  );

  const member = user.member;
  if (member?.id) {
    if (member.deletedAt) {
      throw new Error(
        `offboardChurchStaffInTransaction: member ${member.id} is soft-deleted; refusing offboard`,
      );
    }
    await clearStaffLeadershipAssignments(tx, churchId, member.id, userId);
    const nextRoles = stripMemberLeadershipRoles(member.roles);
    await tx.member.update({
      where: { id: member.id, churchId },
      data: {
        userId: null,
        roles: { set: nextRoles },
      },
    });
  } else {
    await tx.member.updateMany({
      where: { userId, churchId },
      data: { userId: null },
    });
  }

  await tx.userRole.deleteMany({ where: { userId } });

  if (!deleteUser) {
    const deactivated = await tx.user.updateMany({
      where: { id: userId, churchId },
      data: { isActive: false },
    });
    if (deactivated.count !== 1) {
      throw new Error('offboardChurchStaffInTransaction: tenant user deactivate failed');
    }
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  return {
    memberId: member?.id ?? null,
    provinceReassignments,
  };
}