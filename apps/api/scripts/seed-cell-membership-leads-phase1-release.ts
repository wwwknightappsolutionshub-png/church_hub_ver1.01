/**
 * PlatformBroadcast kind=RELEASE: Cell Membership Leads (postcode capture + assign hub).
 * Run: pnpm exec ts-node --transpile-only scripts/seed-cell-membership-leads-phase1-release.ts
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

const VERSION = '2026.12.16-cell-membership-leads-phase1';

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
    if (!platformAdmin) {
      console.log('No PLATFORM_ADMIN; skip RELEASE seed');
      return;
    }
    const broadcast = await prisma.platformBroadcast.create({
      data: {
        id: randomUUID(),
        kind: 'RELEASE',
        version: VERSION,
        title: 'Cell Membership Leads',
        body: [
          'UK contacts on public outreach capture can optionally share a postcode — opening **Ministry → Cells → Cell Membership Leads** for admins, pastors, and provincial leaders to geocode the address, pick a nearby cell, and assign the person to the roster.',
          'Assigned cell ministers and new members receive notifications; members with an email get a branded **Cell welcome** message you can edit under Communications → Celebrations.',
          'Requires database migration `20261216120000_cell_membership_leads_phase1` on deploy.',
        ].join('\n\n'),
        createdByUserId: platformAdmin.id,
      },
    });
    console.log('Created RELEASE', broadcast.id);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});