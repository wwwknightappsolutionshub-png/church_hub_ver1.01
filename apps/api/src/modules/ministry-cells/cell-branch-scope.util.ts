import type { MinistryCellsRole } from './ministry-cells-access.service';
import { cellBranchScopeForOrgZones } from './cell-org-scope.util';

/** Prisma where fragment: church branches visible to a resolved Ministry/Cells role. */
export function cellBranchScopeWhere(
  churchId: string,
  role: MinistryCellsRole,
  leaderBranchId: string | null,
  leaderProvinceId: string | null,
  deputyBranchIds: string[] = [],
  deputyProvinceIds: string[] = [],
  scopedZoneOrgUnitIds: string[] = [],
): { churchId: string; id?: string | { in: string[] }; provinceId?: string | { in: string[] }; zoneOrgUnitId?: string | { in: string[] } } {
  if (
    (role === 'zonalLeader' || role === 'districtLeader') &&
    scopedZoneOrgUnitIds.length
  ) {
    return cellBranchScopeForOrgZones(churchId, scopedZoneOrgUnitIds);
  }
  if (role === 'cellLeader') {
    const ids = Array.from(
      new Set([...(leaderBranchId ? [leaderBranchId] : []), ...deputyBranchIds]),
    );
    if (ids.length === 0) return { churchId, id: { in: [] } };
    if (ids.length === 1) return { churchId, id: ids[0] };
    return { churchId, id: { in: ids } };
  }
  if (role === 'provincialLeader') {
    const ids = Array.from(
      new Set([...(leaderProvinceId ? [leaderProvinceId] : []), ...deputyProvinceIds]),
    );
    if (ids.length === 0) return { churchId, provinceId: { in: [] } };
    if (ids.length === 1) return { churchId, provinceId: ids[0] };
    return { churchId, provinceId: { in: ids } };
  }
  return { churchId };
}