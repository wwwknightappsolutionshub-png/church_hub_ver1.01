/**
 * Grant WSF_* org minister JWT rows for existing province / org-unit leaders.
 * Run: pnpm exec ts-node --transpile-only scripts/backfill-wsf-org-minister-jwt.ts
 */
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { PrismaClient } from '@prisma/client';
import { syncWsfOrgMinisterRolesForUser } from '../src/modules/ministry-cells/cell-org-minister-role.util';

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

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL missing');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    const userIds = new Set<string>();
    const provinces = await prisma.cellProvince.findMany({
      where: { leaderUserId: { not: null } },
      select: { churchId: true, leaderUserId: true },
    });
    for (const p of provinces) {
      if (p.leaderUserId) userIds.add(`${p.churchId}:${p.leaderUserId}`);
    }
    const orgLeads = await prisma.cellOrgUnit.findMany({
      where: { leaderUserId: { not: null } },
      select: { churchId: true, leaderUserId: true },
    });
    for (const u of orgLeads) {
      if (u.leaderUserId) userIds.add(`${u.churchId}:${u.leaderUserId}`);
    }

    let synced = 0;
    for (const key of userIds) {
      const [churchId, userId] = key.split(':');
      await syncWsfOrgMinisterRolesForUser(prisma as never, churchId, userId);
      synced += 1;
    }
    console.log('Synced WSF org minister JWT for', synced, 'user(s)');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});