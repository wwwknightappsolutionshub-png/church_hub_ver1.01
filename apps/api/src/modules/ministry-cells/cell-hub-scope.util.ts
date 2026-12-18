import type { MinistryCellsResolved, MinistryCellsRole } from './ministry-cells-access.service';
import { cellBranchScopeWhere } from './cell-branch-scope.util';

/** Role used for hub branch/org scope (handles cell minister + parallel z/d/p org seat). */
export function hubScopeRole(ctx: MinistryCellsResolved): MinistryCellsRole {
  if (
    ctx.role === 'cellLeader' &&
    ctx.hubOrgRole &&
    (ctx.hubOrgRole === 'provincialLeader' ||
      ctx.hubOrgRole === 'districtLeader' ||
      ctx.hubOrgRole === 'zonalLeader')
  ) {
    return ctx.hubOrgRole;
  }
  return ctx.role;
}

export function isMinistryCellsHubManager(ctx: MinistryCellsResolved): boolean {
  return (
    ctx.role === 'admin' ||
    ctx.role === 'pastor' ||
    ctx.role === 'wsfAdmin' ||
    ctx.role === 'wsfLeadPastor'
  );
}

/** Org ladder wizard + structure drag (excludes WSF lead pastor). */
export function isMinistryCellsOrgConfigurator(ctx: MinistryCellsResolved): boolean {
  return ctx.role === 'admin' || ctx.role === 'pastor' || ctx.role === 'wsfAdmin';
}

export function isMinistryCellsHubLeader(ctx: MinistryCellsResolved): boolean {
  const role = hubScopeRole(ctx);
  return (
    isMinistryCellsHubManager(ctx) ||
    role === 'provincialLeader' ||
    role === 'districtLeader' ||
    role === 'zonalLeader'
  );
}

export function cellBranchWhereForContext(churchId: string, ctx: MinistryCellsResolved) {
  const role = hubScopeRole(ctx);
  return cellBranchScopeWhere(
    churchId,
    role,
    ctx.leaderBranchId,
    ctx.leaderProvinceId,
    ctx.deputyBranchIds,
    ctx.deputyProvinceIds,
    ctx.scopedZoneOrgUnitIds,
  );
}