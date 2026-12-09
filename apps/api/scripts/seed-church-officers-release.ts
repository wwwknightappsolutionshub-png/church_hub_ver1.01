/**
 * One-shot: PlatformBroadcast kind=RELEASE for Church Officers / CHOP UX updates.
 * Run: pnpm exec ts-node --transpile-only scripts/seed-church-officers-release.ts
 */
import { randomUUID } from 'crypto';
import { PrismaClient } from '@prisma/client';

const VERSION = '2026.12.09-church-officers-ux';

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

    const title = 'Church Officers & CHOP improvements';
    const body = [
      'Church Officers now adds Pastor or Assistant Pastor accounts only, with clearer guidance.',
      'Church admins can remove staff accounts (except the lead pastor); provincial leadership is reassigned automatically when needed.',
      'Members submit CHOP headcounts to a verification pool — no more “already recorded” block before you submit.',
      'Ministry/Cells province setup uses a full-screen modal so Save stays visible on mobile.',
    ].join('\n\n');

    await prisma.platformBroadcast.create({
      data: {
        id: randomUUID(),
        kind: 'RELEASE',
        version: VERSION,
        title,
        body,
        createdById: platformAdmin?.id ?? null,
        publishedAt: new Date(),
      },
    });
    console.log('Created RELEASE', VERSION);
  } finally {
    await prisma.$disconnect();
  }
}

void main();