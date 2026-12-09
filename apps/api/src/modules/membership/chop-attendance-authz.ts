import type { PrismaService } from '../../prisma/prisma.module';

const CHURCH_STAFF_ROLES = ['ADMIN', 'PASTOR'] as const;

/** Official CHOP register / analytics — church admin and pastor only (not service units). */
export async function canViewChopAttendanceAnalytics(
  prisma: PrismaService,
  userId: string,
  churchId: string,
): Promise<boolean> {
  const user = await prisma.user.findFirst({
    where: { id: userId, churchId, isActive: true },
    include: {
      roles: { include: { role: { select: { name: true } } } },
    },
  });
  if (!user) return false;
  return user.roles.some((r) =>
    CHURCH_STAFF_ROLES.includes(r.role.name as (typeof CHURCH_STAFF_ROLES)[number]),
  );
}