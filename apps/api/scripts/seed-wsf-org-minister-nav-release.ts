/**
 * PlatformBroadcast kind=RELEASE: org minister WSF nav + sign-in church slug fixes.
 * Run: pnpm exec ts-node --transpile-only scripts/seed-wsf-org-minister-nav-release.ts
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

const VERSION = '2026.12.20-wsf-org-minister-nav';

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL missing — run from repo with root .env or apps/api/.env');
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

    const title = 'WSF district & zonal minister navigation';
    const body = [
      'District and Zonal ministers now see a scoped WSF tool sidebar (cells, map, analytics, reports, outreach, CHOP, and calendar when enabled).',
      'Sign-in after setting a password uses your church workspace automatically. If you use the same email at more than one church, choose your workspace on sign-in or when requesting a magic link or password reset.',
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
            category: 'FEATURE',
            version: VERSION,
          },
        });
      }
    }

    if (notifRows.length) {
      await prisma.notification.createMany({ data: notifRows });
    }

    if (!platformAdmin) {
      console.error('No PLATFORM_ADMIN user — cannot create RELEASE broadcast.');
      return;
    }

    const broadcast = await prisma.platformBroadcast.create({
      data: {
        title,
        body,
        audience: 'ALL',
        sendEmail: false,
        createdByUserId: platformAdmin.id,
        notificationCount: notifRows.length,
        kind: 'RELEASE',
        category: 'FEATURE',
        version: VERSION,
        deliveries: { create: churches.map((c) => ({ churchId: c.id })) },
      },
    });

    console.log('Created RELEASE', broadcast.id, 'notifications', notifRows.length);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});