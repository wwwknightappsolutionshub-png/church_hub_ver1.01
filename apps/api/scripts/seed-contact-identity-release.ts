/**
 * PlatformBroadcast kind=RELEASE for church-wide contact identity policy.
 * Run: pnpm exec ts-node --transpile-only scripts/seed-contact-identity-release.ts
 */
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { randomUUID } from 'crypto';
import { PrismaClient } from '@prisma/client';
import { CONTACT_IDENTITY_EXISTS_MESSAGE } from '@church-hub/shared-types';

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

const VERSION = '2026.12.09-contact-identity';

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
    const title = 'One member, one email, one phone';
    const body = [
      'Church_Hub now enforces a single email and phone per person across members and staff accounts in your church.',
      `When a duplicate is detected, users see: “${CONTACT_IDENTITY_EXISTS_MESSAGE}”.`,
      'This applies when adding congregants, staff, cell ministers, outreach capture, public QR registration, and landing membership signup.',
      'Public forms include rate limiting; unusually high lookup volume triggers a security alert to church admins.',
    ].join('\n\n');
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
    console.log('Created RELEASE', broadcast.id);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});