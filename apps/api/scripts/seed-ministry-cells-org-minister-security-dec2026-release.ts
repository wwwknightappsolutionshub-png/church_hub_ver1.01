/**
 * PlatformBroadcast kind=RELEASE — org minister replace hardening + dashboard modal stacking.
 * Run: pnpm exec ts-node --transpile-only scripts/seed-ministry-cells-org-minister-security-dec2026-release.ts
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

const VERSION = '2026.12.19-ministry-cells-org-minister-security';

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
    if (!platformAdmin) {
      console.log('No PLATFORM_ADMIN; skip RELEASE seed');
      return;
    }

    const title = 'Ministry/Cells security & mobile overlays';
    const body = [
      'Provincial minister replacement no longer overwrites district or zonal leader seats under the same province — only the provincial org seat is updated.',
      'Replacement ministers are validated for exclusive leadership, district/zonal picks require matching WSF minister roles, and full audit entries are recorded for both the outgoing and incoming leader.',
      'Dashboard sheets and modals (ministers, calendar, hubs, children import, and more) now render above the mobile tab bar with correct scroll locking.',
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
          type: 'PLATFORM_BROADCAST',
          data: { kind: 'RELEASE', version: VERSION, category: 'security' },
        });
      }
    }

    const broadcast = await prisma.platformBroadcast.create({
      data: {
        id: randomUUID(),
        kind: 'RELEASE',
        version: VERSION,
        title,
        body,
        createdByUserId: platformAdmin.id,
      },
    });

    if (notifRows.length) {
      await prisma.notification.createMany({ data: notifRows, skipDuplicates: true });
    }

    console.log('Created RELEASE', broadcast.id, VERSION, 'notifications', notifRows.length);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});