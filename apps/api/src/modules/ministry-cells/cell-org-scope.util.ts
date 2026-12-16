import type { CellOrgLevelKey as PrismaOrgLevel } from '@prisma/client';
import type { MinistryCellsRole } from './ministry-cells-access.service';

/** Collect zone org-unit ids that roll up to a district or single zone. */
export async function zoneOrgUnitIdsForOrgLeader(
  prisma: {
    cellOrgUnit: {
      findMany: (args: object) => Promise<{ id: string }[]>;
      findFirst: (args: object) => Promise<{ id: string; levelKey: PrismaOrgLevel } | null>;
    };
  },
  churchId: string,
  leaderOrgUnitId: string,
  levelKey: PrismaOrgLevel,
): Promise<string[]> {
  if (levelKey === 'ZONE') return [leaderOrgUnitId];
  if (levelKey === 'DISTRICT') {
    const zones = await prisma.cellOrgUnit.findMany({
      where: { churchId, parentId: leaderOrgUnitId, levelKey: 'ZONE' },
      select: { id: true },
    });
    return zones.map((z) => z.id);
  }
  if (levelKey === 'PROVINCE') {
    const districts = await prisma.cellOrgUnit.findMany({
      where: { churchId, parentId: leaderOrgUnitId, levelKey: 'DISTRICT' },
      select: { id: true },
    });
    const districtIds = districts.map((d) => d.id);
    const directZones = await prisma.cellOrgUnit.findMany({
      where: {
        churchId,
        parentId: leaderOrgUnitId,
        levelKey: 'ZONE',
      },
      select: { id: true },
    });
    const zonesUnderDistrict =
      districtIds.length > 0
        ? await prisma.cellOrgUnit.findMany({
            where: { churchId, parentId: { in: districtIds }, levelKey: 'ZONE' },
            select: { id: true },
          })
        : [];
    return [...directZones, ...zonesUnderDistrict].map((z) => z.id);
  }
  return [];
}

export function cellBranchScopeForOrgZones(
  churchId: string,
  zoneOrgUnitIds: string[],
): { churchId: string; zoneOrgUnitId?: string | { in: string[] } } {
  if (!zoneOrgUnitIds.length) return { churchId, zoneOrgUnitId: { in: [] } };
  if (zoneOrgUnitIds.length === 1) return { churchId, zoneOrgUnitId: zoneOrgUnitIds[0] };
  return { churchId, zoneOrgUnitId: { in: zoneOrgUnitIds } };
}

type OrgUnitLink = { id: string; cellProvinceId: string | null; parentId: string | null };

export async function provinceIdForOrgUnit(
  prisma: {
    cellOrgUnit: {
      findFirst: (args: object) => Promise<OrgUnitLink | null>;
    };
  },
  churchId: string,
  unit: OrgUnitLink,
): Promise<string | null> {
  if (unit.cellProvinceId) return unit.cellProvinceId;
  let current: OrgUnitLink | null = unit;
  const seen = new Set<string>();
  while (current?.parentId && !seen.has(current.id)) {
    seen.add(current.id);
    const parent = await prisma.cellOrgUnit.findFirst({
      where: { id: current.parentId, churchId },
      select: { id: true, cellProvinceId: true, parentId: true },
    });
    if (!parent) break;
    if (parent.cellProvinceId) return parent.cellProvinceId;
    current = parent;
  }
  return null;
}

export function ministryRoleGrantsHubRead(role: MinistryCellsRole): boolean {
  return (
    role === 'admin' ||
    role === 'pastor' ||
    role === 'provincialLeader' ||
    role === 'districtLeader' ||
    role === 'zonalLeader'
  );
}