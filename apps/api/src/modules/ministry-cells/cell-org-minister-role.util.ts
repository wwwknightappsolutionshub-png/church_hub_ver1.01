import type { CellOrgLevelKey, WsfOrgMinisterRoleName } from '@church-hub/shared-types';
import { WSF_ORG_MINISTER_ROLE_NAMES } from '@church-hub/shared-types';
import type { PrismaService } from '../../prisma/prisma.service';
import { revokeRefreshTokensForUser } from './cell-minister-role.util';

export function wsfOrgRoleForLevel(level: CellOrgLevelKey): WsfOrgMinisterRoleName | null {
  switch (level) {
    case 'province':
      return 'WSF_PROVINCIAL_MINISTER';
    case 'district':
      return 'WSF_DISTRICT_MINISTER';
    case 'zone':
      return 'WSF_ZONAL_MINISTER';
    default:
      return null;
  }
}

export async function ensureWsfOrgMinisterRole(
  prisma: PrismaService,
  roleName: WsfOrgMinisterRoleName,
) {
  return prisma.role.upsert({
    where: { name: roleName },
    update: {},
    create: {
      name: roleName,
      description: `WSF org minister — ${roleName.replace(/_/g, ' ').toLowerCase()}`,
      permissions: {
        create: [{ resource: 'ministry-cells', action: 'org-minister' }],
      },
    },
  });
}

export async function grantWsfOrgMinisterRole(
  prisma: PrismaService,
  userId: string,
  roleName: WsfOrgMinisterRoleName,
) {
  const role = await ensureWsfOrgMinisterRole(prisma, roleName);
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId, roleId: role.id } },
    update: {},
    create: { userId, roleId: role.id },
  });
}

async function neededOrgMinisterRoles(
  prisma: PrismaService,
  churchId: string,
  userId: string,
): Promise<Set<WsfOrgMinisterRoleName>> {
  const needed = new Set<WsfOrgMinisterRoleName>();

  const province = await prisma.cellProvince.findFirst({
    where: { churchId, leaderUserId: userId },
    select: { id: true },
  });
  if (province) needed.add('WSF_PROVINCIAL_MINISTER');

  const orgUnits = await prisma.cellOrgUnit.findMany({
    where: { churchId, leaderUserId: userId },
    select: { levelKey: true },
  });
  for (const unit of orgUnits) {
    const level =
      unit.levelKey === 'PROVINCE'
        ? 'province'
        : unit.levelKey === 'DISTRICT'
          ? 'district'
          : unit.levelKey === 'ZONE'
            ? 'zone'
            : null;
    if (!level) continue;
    const role = wsfOrgRoleForLevel(level);
    if (role) needed.add(role);
  }

  return needed;
}

/** Grant or revoke WSF org minister JWT rows from province + org-unit leadership seats. */
export async function syncWsfOrgMinisterRolesForUser(
  prisma: PrismaService,
  churchId: string,
  userId: string,
): Promise<{ granted: WsfOrgMinisterRoleName[]; revoked: WsfOrgMinisterRoleName[] }> {
  const needed = await neededOrgMinisterRoles(prisma, churchId, userId);
  const granted: WsfOrgMinisterRoleName[] = [];
  const revoked: WsfOrgMinisterRoleName[] = [];

  for (const roleName of needed) {
    await grantWsfOrgMinisterRole(prisma, userId, roleName);
    granted.push(roleName);
  }

  const roles = await prisma.role.findMany({
    where: { name: { in: [...WSF_ORG_MINISTER_ROLE_NAMES] } },
    select: { id: true, name: true },
  });
  const roleIdByName = new Map(roles.map((r) => [r.name, r.id]));

  for (const roleName of WSF_ORG_MINISTER_ROLE_NAMES) {
    if (needed.has(roleName)) continue;
    const roleId = roleIdByName.get(roleName);
    if (!roleId) continue;
    const deleted = await prisma.userRole.deleteMany({
      where: { userId, roleId },
    });
    if (deleted.count) revoked.push(roleName);
  }

  if (revoked.length) {
    await revokeRefreshTokensForUser(prisma, userId);
  }

  return { granted, revoked };
}