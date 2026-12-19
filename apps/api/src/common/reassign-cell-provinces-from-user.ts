import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export type ProvinceLeaderReassignment = {
  provinceId: string;
  previousLeaderUserId: string;
  newLeaderUserId: string;
};

async function findProvincialLeaderReplacement(
  tx: Prisma.TransactionClient,
  churchId: string,
  excludeUserId: string,
  preferUserId: string,
): Promise<string | null> {
  const existingLeaders = await tx.cellProvince.findMany({
    where: { churchId },
    select: { leaderUserId: true },
  });
  const leaderSet = new Set(existingLeaders.map((p) => p.leaderUserId));
  if (preferUserId !== excludeUserId && !leaderSet.has(preferUserId)) {
    const preferred = await tx.user.findFirst({
      where: { id: preferUserId, churchId, isActive: true },
      select: { id: true },
    });
    if (preferred) return preferred.id;
  }
  const candidates = await tx.user.findMany({
    where: {
      churchId,
      isActive: true,
      id: { not: excludeUserId },
      roles: {
        some: {
          role: { name: { in: ['ADMIN', 'PASTOR', 'ASSISTANT_PASTOR', 'PROVINCIAL_LEADER'] } },
        },
      },
    },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  for (const c of candidates) {
    if (!leaderSet.has(c.id)) return c.id;
  }
  return null;
}

/**
 * Reassign provincial cell leadership before offboarding / deleting a user.
 */
export async function reassignCellProvincesFromUser(
  tx: Prisma.TransactionClient,
  churchId: string,
  offboardedUserId: string,
  actorUserId: string,
): Promise<ProvinceLeaderReassignment[]> {
  const provinces = await tx.cellProvince.findMany({
    where: { churchId, leaderUserId: offboardedUserId },
    select: { id: true, name: true },
  });
  const reassignments: ProvinceLeaderReassignment[] = [];
  for (const province of provinces) {
    const replacement = await findProvincialLeaderReplacement(
      tx,
      churchId,
      offboardedUserId,
      actorUserId,
    );
    if (!replacement) {
      throw new BadRequestException(
        `Cannot delete this account: province “${province.name}” needs another provincial leader assigned in Ministry/Cells first.`,
      );
    }
    await tx.cellProvince.update({
      where: { id: province.id, churchId },
      data: { leaderUserId: replacement },
    });
    reassignments.push({
      provinceId: province.id,
      previousLeaderUserId: offboardedUserId,
      newLeaderUserId: replacement,
    });
  }
  return reassignments;
}