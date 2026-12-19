import type { MinistryCellsResolved } from './ministry-cells-access.service';
import { hubScopeRole } from './cell-hub-scope.util';

type OrgUnitViewerRow = {
  id: string;
  parentId: string | null;
  cellProvinceId: string | null;
};

export function provinceIdByOrgUnitId(units: OrgUnitViewerRow[]): Map<string, string | null> {
  const byId = new Map(units.map((u) => [u.id, u]));
  const cache = new Map<string, string | null>();
  const resolve = (id: string): string | null => {
    if (cache.has(id)) return cache.get(id) ?? null;
    const u = byId.get(id);
    if (!u) return null;
    if (u.cellProvinceId) {
      cache.set(id, u.cellProvinceId);
      return u.cellProvinceId;
    }
    if (!u.parentId) {
      cache.set(id, null);
      return null;
    }
    const p = resolve(u.parentId);
    cache.set(id, p);
    return p;
  };
  for (const u of units) resolve(u.id);
  return cache;
}

/** Org units visible on hierarchy + rollups for the current viewer. */
export function filterOrgUnitsForViewer<T extends OrgUnitViewerRow & { id: string }>(
  ctx: MinistryCellsResolved,
  units: T[],
  provByUnit: Map<string, string | null>,
): T[] {
  const role = hubScopeRole(ctx);
  if (
    role === 'admin' ||
    role === 'pastor' ||
    role === 'wsfAdmin' ||
    role === 'wsfLeadPastor'
  ) {
    return units;
  }
  if (role === 'zonalLeader' && ctx.leaderOrgUnitId) {
    return units.filter((u) => u.id === ctx.leaderOrgUnitId);
  }
  if (role === 'districtLeader' && ctx.leaderOrgUnitId) {
    return units.filter(
      (u) => u.id === ctx.leaderOrgUnitId || u.parentId === ctx.leaderOrgUnitId,
    );
  }
  if (role === 'provincialLeader' && ctx.leaderProvinceId) {
    return units.filter((u) => provByUnit.get(u.id) === ctx.leaderProvinceId);
  }
  return [];
}