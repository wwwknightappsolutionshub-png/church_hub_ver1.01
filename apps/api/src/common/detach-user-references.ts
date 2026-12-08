import { Prisma } from '@prisma/client';

/**
 * Clear Restrict FKs that point at users so a user row (or church cascade) can delete.
 * Prisma default onDelete is Restrict for several author/assignee fields.
 *
 * Callers with Prisma `$extends` interactive transactions should cast: `tx as never`.
 */
export type DetachUserReferencesOptions = {
  /** Tenant scope for leadership / reporting cleanup (defense in depth). */
  churchId?: string;
};

export async function detachUserReferences(
  tx: Prisma.TransactionClient,
  userIds: string[],
  options?: DetachUserReferencesOptions,
) {
  if (!userIds.length) return;

  const byUser = { in: userIds };
  const churchScope = options?.churchId
    ? { serviceUnit: { churchId: options.churchId } }
    : {};

  const linkedMembers = await tx.member.findMany({
    where: {
      userId: byUser,
      ...(options?.churchId ? { churchId: options.churchId } : {}),
    },
    select: { id: true },
  });
  const memberIds = linkedMembers.map((m) => m.id);
  if (memberIds.length) {
    await tx.serviceUnitLeader.deleteMany({
      where: { memberId: { in: memberIds }, ...churchScope },
    });
    await tx.workforceReportingAssignment.deleteMany({
      where: {
        memberId: { in: memberIds },
        ...(options?.churchId ? { churchId: options.churchId } : {}),
      },
    });
  }

  await tx.member.updateMany({ where: { userId: byUser }, data: { userId: null } });
  await tx.followUp.updateMany({ where: { assignedToId: byUser }, data: { assignedToId: null } });
  await tx.notification.updateMany({ where: { userId: byUser }, data: { userId: null } });
  await tx.serviceUnitJoinRequest.updateMany({
    where: { reviewedById: byUser },
    data: { reviewedById: null },
  });
  await tx.communitySupportRequest.updateMany({
    where: { approvedById: byUser },
    data: { approvedById: null },
  });
  await tx.mentorApplication.updateMany({
    where: { approvedById: byUser },
    data: { approvedById: null },
  });
  await tx.devotionalPlan.updateMany({
    where: { createdById: byUser },
    data: { createdById: null },
  });
  await tx.devotionalPdfImport.updateMany({
    where: { uploadedById: byUser },
    data: { uploadedById: null },
  });
  await tx.youthHelpRequest.updateMany({
    where: { assignedToId: byUser },
    data: { assignedToId: null },
  });
  await tx.youthQuestion.updateMany({
    where: { assignedToId: byUser },
    data: { assignedToId: null },
  });

  await tx.cellBranch.updateMany({
    where: {
      leaderUserId: byUser,
      ...(options?.churchId ? { churchId: options.churchId } : {}),
    },
    data: { leaderUserId: null },
  });
  await tx.cellLeadershipDeputy.deleteMany({
    where: {
      userId: byUser,
      ...(options?.churchId ? { churchId: options.churchId } : {}),
    },
  });

  await tx.message.deleteMany({ where: { senderId: byUser } });
  await tx.inAppMessage.deleteMany({
    where: { OR: [{ senderId: byUser }, { recipientId: byUser }] },
  });
  // Pastoral notes are soft-deleted only — callers must block hard user delete when notes exist.
  await tx.counselingSession.deleteMany({ where: { authorId: byUser } });
  await tx.youthHelpResponse.deleteMany({ where: { authorId: byUser } });
  await tx.youthAnswer.deleteMany({ where: { authorId: byUser } });
  await tx.sermonNote.deleteMany({ where: { createdById: byUser } });
}