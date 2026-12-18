type OrgUnitRow = {
  id: string;
  name: string;
  levelKey: 'PROVINCE' | 'DISTRICT' | 'ZONE';
  parentId: string | null;
};

type AttendanceRow = {
  branchId: string;
  presentCount: number;
  meetingDate: Date | null;
  weekStart: Date;
};

export type OrgMonthlyAttendanceBucket = {
  orgUnitId: string;
  orgUnitName: string;
  levelKey: 'zone' | 'district';
  month: string;
  meetingCount: number;
  totalPresent: number;
  avgPresent: number;
  branchesReporting: number;
  branchCount: number;
};

function monthKeyUtc(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function attendanceMonth(row: AttendanceRow): string {
  const d = row.meetingDate ?? row.weekStart;
  return monthKeyUtc(d);
}

function zoneIdsUnderUnit(unitId: string, units: OrgUnitRow[]): string[] {
  const byParent = new Map<string, OrgUnitRow[]>();
  for (const u of units) {
    if (!u.parentId) continue;
    const list = byParent.get(u.parentId) ?? [];
    list.push(u);
    byParent.set(u.parentId, list);
  }
  const unit = units.find((u) => u.id === unitId);
  if (!unit) return [];
  if (unit.levelKey === 'ZONE') return [unitId];
  const kids = byParent.get(unitId) ?? [];
  return kids.flatMap((k) => zoneIdsUnderUnit(k.id, units));
}

function districtIdForZone(
  zoneId: string,
  unitsById: Map<string, OrgUnitRow>,
): string | null {
  const zone = unitsById.get(zoneId);
  if (!zone) return null;
  let current: OrgUnitRow | undefined = zone;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    if (current.levelKey === 'DISTRICT') return current.id;
    if (!current.parentId) break;
    current = unitsById.get(current.parentId);
  }
  return null;
}

export function buildOrgMonthlyAttendanceRows(input: {
  groupBy: 'zone' | 'district';
  orgUnits: OrgUnitRow[];
  branchZoneById: Map<string, string | null>;
  branchIdsInScope: Set<string>;
  attendance: AttendanceRow[];
}): OrgMonthlyAttendanceBucket[] {
  const unitsById = new Map(input.orgUnits.map((u) => [u.id, u]));
  const branchCountByOrg = new Map<string, Set<string>>();
  const buckets = new Map<
    string,
    {
      orgUnitId: string;
      orgUnitName: string;
      levelKey: 'zone' | 'district';
      month: string;
      meetingCount: number;
      totalPresent: number;
      branchIds: Set<string>;
    }
  >();

  const registerBranch = (orgUnitId: string, branchId: string) => {
    const set = branchCountByOrg.get(orgUnitId) ?? new Set<string>();
    set.add(branchId);
    branchCountByOrg.set(orgUnitId, set);
  };

  for (const [branchId, zoneId] of input.branchZoneById) {
    if (!input.branchIdsInScope.has(branchId) || !zoneId) continue;
    let orgUnitId: string | null = zoneId;
    if (input.groupBy === 'district') {
      orgUnitId = districtIdForZone(zoneId, unitsById);
    }
    if (!orgUnitId) continue;
    registerBranch(orgUnitId, branchId);
  }

  for (const row of input.attendance) {
    if (!input.branchIdsInScope.has(row.branchId)) continue;
    const zoneId = input.branchZoneById.get(row.branchId);
    if (!zoneId) continue;
    let orgUnitId = zoneId;
    let levelKey: 'zone' | 'district' = 'zone';
    if (input.groupBy === 'district') {
      const distId = districtIdForZone(zoneId, unitsById);
      if (!distId) continue;
      orgUnitId = distId;
      levelKey = 'district';
    }
    const unit = unitsById.get(orgUnitId);
    if (!unit) continue;
    const month = attendanceMonth(row);
    const key = `${orgUnitId}:${month}`;
    const existing = buckets.get(key) ?? {
      orgUnitId,
      orgUnitName: unit.name,
      levelKey,
      month,
      meetingCount: 0,
      totalPresent: 0,
      branchIds: new Set<string>(),
    };
    existing.meetingCount += 1;
    existing.totalPresent += row.presentCount;
    existing.branchIds.add(row.branchId);
    buckets.set(key, existing);
  }

  return Array.from(buckets.values())
    .map((b) => {
      const branchCount = branchCountByOrg.get(b.orgUnitId)?.size ?? 0;
      return {
        orgUnitId: b.orgUnitId,
        orgUnitName: b.orgUnitName,
        levelKey: b.levelKey,
        month: b.month,
        meetingCount: b.meetingCount,
        totalPresent: b.totalPresent,
        avgPresent:
          b.meetingCount > 0
            ? Math.round((b.totalPresent / b.meetingCount) * 10) / 10
            : 0,
        branchesReporting: b.branchIds.size,
        branchCount,
      };
    })
    .sort((a, b) => b.month.localeCompare(a.month) || a.orgUnitName.localeCompare(b.orgUnitName));
}

export function zonesUnderOrgUnits(orgUnits: OrgUnitRow[], unitIds: string[]): Set<string> {
  const out = new Set<string>();
  for (const id of unitIds) {
    for (const z of zoneIdsUnderUnit(id, orgUnits)) out.add(z);
  }
  return out;
}