/**
 * Backfill User.phoneNormalized and member_contact_phones from existing rows.
 * Run after migration 20261209180000_member_contact_phone_normalized.
 *
 * pnpm exec ts-node --transpile-only scripts/backfill-member-contact-phones.ts
 */
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { PrismaClient } from '@prisma/client';
import {
  collectNormalizedPhones,
  normalizeChurchContactPhone,
} from '../src/common/identity/church-contact-identity.util';
import { randomUUID } from 'crypto';

function loadEnvFile(path: string) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadEnvFile(resolve(__dirname, '../../../.env'));
loadEnvFile(resolve(__dirname, '../../.env'));

const BATCH = 200;

async function main() {
  const prisma = new PrismaClient();
  try {
    let userCursor: string | undefined;
    let usersUpdated = 0;
    for (;;) {
      const users = await prisma.user.findMany({
        where: { churchId: { not: null }, phone: { not: null } },
        select: { id: true, phone: true },
        take: BATCH,
        ...(userCursor ? { skip: 1, cursor: { id: userCursor } } : {}),
        orderBy: { id: 'asc' },
      });
      if (!users.length) break;
      for (const u of users) {
        const phoneNormalized = normalizeChurchContactPhone(u.phone) ?? null;
        await prisma.user.update({
          where: { id: u.id },
          data: { phoneNormalized },
        });
        usersUpdated++;
      }
      userCursor = users[users.length - 1]?.id;
      if (users.length < BATCH) break;
    }

    let memberCursor: string | undefined;
    let membersSynced = 0;
    for (;;) {
      const members = await prisma.member.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          churchId: true,
          phone: true,
          cellPhone: true,
          homePhone: true,
          workPhone: true,
        },
        take: BATCH,
        ...(memberCursor ? { skip: 1, cursor: { id: memberCursor } } : {}),
        orderBy: { id: 'asc' },
      });
      if (!members.length) break;
      for (const m of members) {
        const normalized = collectNormalizedPhones([
          m.phone,
          m.cellPhone,
          m.homePhone,
          m.workPhone,
        ]);
        await prisma.memberContactPhone.deleteMany({ where: { memberId: m.id } });
        if (normalized.length) {
          await prisma.memberContactPhone.createMany({
            data: normalized.map((normalizedPhone) => ({
              id: randomUUID(),
              churchId: m.churchId,
              memberId: m.id,
              normalized: normalizedPhone,
            })),
            skipDuplicates: true,
          });
        }
        membersSynced++;
      }
      memberCursor = members[members.length - 1]?.id;
      if (members.length < BATCH) break;
    }

    console.log(`Backfill complete: ${usersUpdated} users, ${membersSynced} members`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});