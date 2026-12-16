/**
 * PlatformBroadcast kind=RELEASE: Phase 4 cell report packages.
 * Run: pnpm exec ts-node --transpile-only scripts/seed-phase4-report-packages-release.ts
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

const VERSION = '2026.12.16-phase4-report-packages';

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
      where: { roles: { some: { role: { name: 'PLATFORM_ADMIN' } } } } },
      select: { id: true },
    });
    if (!platformAdmin) {
      console.log('No PLATFORM_ADMIN; skip RELEASE seed');
      return;
    }
    await prisma.platformBroadcast.create({
      data: {
        id: randomUUID(),
        kind: 'RELEASE',
        version: VERSION,
        title: 'Ministry/Cells hierarchical report packages',
        body: [
          'Weekly cell `WEEKLY_REPORT` rows roll into **zone weekly** packages, then **district quarterly** and **provincial quarterly** packages under Ministry → Cells → Report packages.',
          'Also: monthly/quarterly cell form types, email digests, client PDF export, SLA reminders, and parent **return for revision** on submitted packages.',
          'Org assistants can submit on behalf with audit. Migrations: `20261216180000_cell_report_packages_phase4`, `20261216200000_cell_report_package_extensions`.',
        ].join('\n\n'),
        createdByUserId: platformAdmin.id,
      },
    });
    console.log('Created RELEASE', VERSION);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});