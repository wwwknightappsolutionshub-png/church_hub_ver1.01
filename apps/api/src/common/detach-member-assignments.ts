import { Prisma } from '@prisma/client';
import { releasedUserEmail } from './released-identity.util';

/**
 * Remove ministry and leadership assignments when a member is soft-deleted.
 * Keeps the member row (deletedAt) for restore; clears access and roster slots.
 *
 * Callers with Prisma `$extends` interactive transactions should cast: `tx as never`.
 */
export async function detachMemberAssignments(
  tx: Prisma.TransactionClient,
  churchId: string,
  memberId: string,
  userId: string | null | undefined,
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

  if (userId) {
    await tx.cellBranch.updateMany({
      where: { churchId, leaderUserId: userId },
      data: { leaderUserId: null },
    });
    await tx.cellLeadershipDeputy.deleteMany({ where: { churchId, userId } });
    await tx.userRole.deleteMany({ where: { userId } });
    await tx.user.updateMany({
      where: { id: userId, churchId },
      data: {
        isActive: false,
        email: releasedUserEmail(userId),
        phone: null,
        phoneNormalized: null,
      },
    });
  }

  await tx.memberContactPhone.deleteMany({ where: { memberId } });

  await tx.member.update({
    where: { id: memberId },
    data: {
      deletedAt: new Date(),
      userId: null,
      email: null,
      workEmail: null,
      phone: null,
      homePhone: null,
      workPhone: null,
      cellPhone: null,
      roles: { set: [] },
    },
  });
}