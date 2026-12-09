import { randomUUID } from 'crypto';
import type { PrismaService } from '../../prisma/prisma.service';
import { collectNormalizedPhones, normalizeChurchContactPhone } from './church-contact-identity.util';

export async function syncUserPhoneNormalized(
  prisma: Pick<PrismaService, 'user'>,
  userId: string,
  rawPhone?: string | null,
): Promise<void> {
  const phoneNormalized = normalizeChurchContactPhone(rawPhone) ?? null;
  await prisma.user.update({
    where: { id: userId },
    data: { phoneNormalized },
  });
}

export async function syncMemberContactPhones(
  prisma: Pick<PrismaService, 'memberContactPhone'>,
  churchId: string,
  memberId: string,
  fields: {
    phone?: string | null;
    cellPhone?: string | null;
    homePhone?: string | null;
    workPhone?: string | null;
  },
): Promise<void> {
  const normalized = collectNormalizedPhones([
    fields.phone,
    fields.cellPhone,
    fields.homePhone,
    fields.workPhone,
  ]);
  await prisma.memberContactPhone.deleteMany({ where: { memberId } });
  if (normalized.length === 0) return;
  await prisma.memberContactPhone.createMany({
    data: normalized.map((normalizedPhone) => ({
      id: randomUUID(),
      churchId,
      memberId,
      normalized: normalizedPhone,
    })),
    skipDuplicates: true,
  });
}

export async function clearMemberContactPhones(
  prisma: Pick<PrismaService, 'memberContactPhone'>,
  memberId: string,
): Promise<void> {
  await prisma.memberContactPhone.deleteMany({ where: { memberId } });
}

export async function syncMemberContactPhonesFromDb(
  prisma: Pick<PrismaService, 'member' | 'memberContactPhone'>,
  memberId: string,
): Promise<void> {
  const member = await prisma.member.findFirst({
    where: { id: memberId, deletedAt: null },
    select: {
      churchId: true,
      phone: true,
      cellPhone: true,
      homePhone: true,
      workPhone: true,
    },
  });
  if (!member) {
    await clearMemberContactPhones(prisma, memberId);
    return;
  }
  await syncMemberContactPhones(prisma, member.churchId, memberId, member);
}