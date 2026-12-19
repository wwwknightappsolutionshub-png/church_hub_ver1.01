import { WSF_ORG_MINISTER_ROLE_NAMES } from './wsf-roles';

export const MINISTRY_CELLS_HAT_WSF_COMMAND = '__ministry_hat_wsf_command__';
export const MINISTRY_CELLS_HAT_HUB = '__ministry_hat_cells_hub__';
/** Same id as legacy cell minister workspace switcher entry. */
export const MINISTRY_CELLS_HAT_CELL_MINISTER = '__cell_minister_workspace__';

export type MinistryCellsHatId =
  | typeof MINISTRY_CELLS_HAT_WSF_COMMAND
  | typeof MINISTRY_CELLS_HAT_HUB
  | typeof MINISTRY_CELLS_HAT_CELL_MINISTER;

export type MinistryCellsHatOption = {
  id: MinistryCellsHatId;
  label: string;
  href: string;
  rank: number;
};

const ORG_ROLE_RANK: Record<string, number> = {
  WSF_ZONAL_MINISTER: 40,
  WSF_DISTRICT_MINISTER: 35,
  WSF_PROVINCIAL_MINISTER: 30,
  PROVINCIAL_LEADER: 25,
};

function wsfOperationsRank(roles: string[]): number {
  if (roles.includes('WSF_LEAD_PASTOR')) return 60;
  if (roles.includes('WSF_ADMIN')) return 50;
  return 0;
}

function orgMinisterRank(roles: string[]): number {
  let best = 0;
  for (const role of roles) {
    const r = ORG_ROLE_RANK[role];
    if (r && r > best) best = r;
  }
  return best;
}

function orgMinisterLabel(roles: string[]): string {
  if (roles.includes('WSF_ZONAL_MINISTER')) return 'Zonal Minister';
  if (roles.includes('WSF_DISTRICT_MINISTER')) return 'District Minister';
  if (roles.includes('WSF_PROVINCIAL_MINISTER') || roles.includes('PROVINCIAL_LEADER')) {
    return 'Provincial Minister';
  }
  return 'Ministry/Cells';
}

export function buildMinistryCellsHatOptions(input: {
  userRoles?: string[];
  isWsfCommandCentreUser?: boolean;
  isCellBranchWorkspaceUser?: boolean;
  canAccessMinistryCells?: boolean;
  isChurchStaff?: boolean;
}): MinistryCellsHatOption[] {
  const roles = input.userRoles ?? [];
  const hats: MinistryCellsHatOption[] = [];

  if (input.isWsfCommandCentreUser) {
    const rank = wsfOperationsRank(roles);
    let label = 'WSF Command Centre';
    if (roles.includes('WSF_LEAD_PASTOR')) label = 'WSF Lead Pastor';
    else if (roles.includes('WSF_ADMIN')) label = 'WSF Secretary';
    hats.push({
      id: MINISTRY_CELLS_HAT_WSF_COMMAND,
      label,
      href: '/dashboard/wsf',
      rank: rank || 50,
    });
  }

  const orgRank = orgMinisterRank(roles);
  const hasOrgJwt = WSF_ORG_MINISTER_ROLE_NAMES.some((r) => roles.includes(r)) || roles.includes('PROVINCIAL_LEADER');
  if (
    hasOrgJwt &&
    orgRank > 0 &&
    input.canAccessMinistryCells &&
    !input.isChurchStaff
  ) {
    hats.push({
      id: MINISTRY_CELLS_HAT_HUB,
      label: orgMinisterLabel(roles),
      href: '/dashboard/ministry-cells',
      rank: orgRank,
    });
  }

  if (input.isCellBranchWorkspaceUser && !input.isChurchStaff) {
    hats.push({
      id: MINISTRY_CELLS_HAT_CELL_MINISTER,
      label: 'Cell Minister',
      href: '/dashboard/cell-minister',
      rank: 10,
    });
  }

  return hats.sort((a, b) => b.rank - a.rank);
}

export function defaultMinistryCellsHat(
  hats: MinistryCellsHatOption[],
): MinistryCellsHatOption | null {
  return hats[0] ?? null;
}

export function isMinistryCellsHatId(id: string | null | undefined): id is MinistryCellsHatId {
  return (
    id === MINISTRY_CELLS_HAT_WSF_COMMAND ||
    id === MINISTRY_CELLS_HAT_HUB ||
    id === MINISTRY_CELLS_HAT_CELL_MINISTER
  );
}