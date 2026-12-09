import type { PrismaService } from '../../prisma/prisma.module';

const CHURCH_STAFF_ROLES = ['ADMIN', 'PASTOR'] as const;

/** Who may list CHOP analytics (church-wide register / chart) — server source of truth. */
export async function canViewChopAttendanceAnalytics(
  prisma: PrismaService,
  userId: string,
  churchId: string,
): Promise<boolean> {
  const user = await prisma.user.findFirst({
    where: { id: userId, churchId, isActive: true },
    include: { roles: { include: { role: { select: { name: true } } } } },
  });
  if (!user) return false;
  if (
    user.roles.some((r) =>
      CHURCH_STAFF_ROLES.includes(r.role.name as (typeof CHURCH_STAFF_ROLES)[number]),
    )
  ) {
    return true;
  }
  const memberId = (
    await prisma.member.findFirst({
      where: { churchId, userId: user.id, deletedAt: null },
      select: { id: true },
    })
  )?.id;
  if (!memberId) return false;
  const [reporting, leads] = await Promise.all([
    prisma.workforceReportingAssignment.count({ where: { churchId, memberId } }),
    prisma.serviceUnitLeader.count({
      where: { memberId, serviceUnit: { churchId, isActive: true } },
    }),
  ]);
  return reporting > 0 || leads > 0;
}