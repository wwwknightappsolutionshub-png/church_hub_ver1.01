/**
 * PlatformBroadcast kind=RELEASE: admin auth alert policy + branded security emails.
 * Run: pnpm exec ts-node --transpile-only scripts/seed-auth-security-email-policy-release.ts
 */
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { randomUUID } from 'crypto';
import { PrismaClient } from '@prisma/client';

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

const VERSION = '2026.12.21-auth-security-email';

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL missing');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    const existing = await prisma.platformBroadcast.findFirst({
      where: { kind: 'RELEASE', version: VERSION },
    });
    if (existing) {
      console.log('RELEASE already exists', existing.id);
      return;
    }

    const platformAdmin = await prisma.user.findFirst({
      where: { roles: { some: { role: { name: 'PLATFORM_ADMIN' } } } },
      select: { id: true },
    });

    const title = 'Sign-in notifications for church admins';
    const body = [
      'Routine member sign-in and sign-out events are recorded in Security Audit only — admins no longer receive an email for every login.',
      'You will still receive email for unusual activity: repeated failed sign-in attempts, sign-in from a new location after a quiet period, and password changes.',
      'Magic-link, password-reset, and 2FA emails use the standard Church_Hub branded layout.',
    ].join('\n\n');

    const churches = await prisma.church.findMany({
      where: { isActive: true },
      select: { id: true },
    });

    const notifRows: Array<{
      id: string;
      churchId: string;
      userId: string;
      title: string;
      body: string;
      type: string;
      data: object;
    }> = [];

    for (const c of churches) {
      const users = await prisma.user.findMany({
        where: { churchId: c.id, isActive: true },
        select: { id: true },
      });
      for (const u of users) {
        notifRows.push({
          id: randomUUID(),
          churchId: c.id,
          userId: u.id,
          title,
          body,
          type: 'PLATFORM_RELEASE',
          data: {
            source: 'platform',
            kind: 'RELEASE',
            category: 'SECURITY',
            version: VERSION,
          },
        });
      }
    }

    if (!platformAdmin) {
      console.error('No PLATFORM_ADMIN user — cannot create RELEASE broadcast.');
      process.exit(1);
    }

    const existingNotifCount = await prisma.notification.count({
      where: {
        type: 'PLATFORM_RELEASE',
        data: { path: ['version'], equals: VERSION },
      },
    });

    let notificationCount = existingNotifCount;
    if (existingNotifCount > 0) {
      console.log(`Notifications already present (${existingNotifCount}), skipping createMany`);
    } else if (notifRows.length) {
      await prisma.notification.createMany({ data: notifRows });
      notificationCount = notifRows.length;
    }

    const broadcast = await prisma.platformBroadcast.create({
      data: {
        title,
        body,
        audience: 'ALL',
        sendEmail: false,
        createdByUserId: platformAdmin.id,
        notificationCount,
        kind: 'RELEASE',
        category: 'SECURITY',
        version: VERSION,
        deliveries: { create: churches.map((c) => ({ churchId: c.id })) },
      },
    });

    console.log(`RELEASE ${VERSION} created (${broadcast.id}); notifications=${notificationCount}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});