/**
 * PlatformBroadcast kind=RELEASE: Establishment layout, CHOP validation, analytics exports.
 * Run: pnpm exec ts-node --transpile-only scripts/seed-membership-ux-release.ts
 */
import { randomUUID } from 'crypto';
import { PrismaClient } from '@prisma/client';

const VERSION = '2026.12.11-membership-ux';

async function main() {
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

    const title = 'Membership analytics & CHOP improvements';
    const body = [
      'Membership Analytics: service unit reporting on Overview; CSV export uses your active filters (audited on the server); PDF opens a print-ready leadership summary.',
      'CHOP: dates limited to today and yesterday (church time). Headcount checks ensure testifiers do not exceed total present.',
      'Establishment: view tabs moved to the hero; pipeline stage filters sit directly under the banner.',
      'Platform owners: new Overview, dedicated Module delegation (tenant flags + per-user hide/show), and richer analytics.',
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