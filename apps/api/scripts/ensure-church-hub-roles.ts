/**
 * Idempotent Role upserts for production (WSF secretary, org ministers, etc.).
 * Run after migrate on VPS:
 *   pnpm exec ts-node --transpile-only apps/api/scripts/ensure-church-hub-roles.ts
 */
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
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

const wsfHubPermissions = [
  { resource: 'ministry-cells', action: 'read' },
  { resource: 'ministry-cells', action: 'write' },
  { resource: 'ministry-cells', action: 'province-report' },
];

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL missing');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    await prisma.role.upsert({
      where: { name: 'WSF_ADMIN' },
      update: { description: 'WSF Secretary — ops, config, and hub command centre' },
      create: {
        name: 'WSF_ADMIN',
        description: 'WSF Secretary — ops, config, and hub command centre',
        permissions: { create: wsfHubPermissions },
      },
    });
    await prisma.role.upsert({
      where: { name: 'WSF_LEAD_PASTOR' },
      update: { description: 'WSF Lead Pastor — full WSF system CRUD' },
      create: {
        name: 'WSF_LEAD_PASTOR',
        description: 'WSF Lead Pastor — full WSF system CRUD',
        permissions: { create: wsfHubPermissions },
      },
    });
    const orgRead = [
      { resource: 'ministry-cells', action: 'read' },
      { resource: 'ministry-cells', action: 'province-report' },
    ];
    for (const [name, description] of [
      ['WSF_PROVINCIAL_MINISTER', 'Provincial org minister — JWT scoped to org subtree'],
      ['WSF_DISTRICT_MINISTER', 'District org minister — JWT scoped to org subtree'],
      ['WSF_ZONAL_MINISTER', 'Zonal org minister — JWT scoped to org subtree'],
    ] as const) {
      await prisma.role.upsert({
        where: { name },
        update: { description },
        create: { name, description, permissions: { create: orgRead } },
      });
    }
    console.log('Church Hub roles ensured (WSF_ADMIN, WSF_LEAD_PASTOR, org ministers)');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});