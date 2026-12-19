import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.module';

export async function resolveChurchIdForSlug(
  prisma: PrismaService,
  churchSlug: string | undefined | null,
): Promise<string | null> {
  const slug = churchSlug?.trim().toLowerCase();
  if (!slug) return null;
  const church = await prisma.church.findFirst({
    where: { slug, isActive: true },
    select: { id: true },
  });
  if (!church) {
    throw new BadRequestException('Unknown church workspace');
  }
  return church.id;
}