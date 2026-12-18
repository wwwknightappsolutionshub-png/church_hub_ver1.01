import { describe, expect, it } from 'vitest';
import {
  MINISTRY_CELLS_HAT_CELL_MINISTER,
  MINISTRY_CELLS_HAT_HUB,
  MINISTRY_CELLS_HAT_WSF_COMMAND,
  buildMinistryCellsHatOptions,
  defaultMinistryCellsHat,
} from '@church-hub/shared-types';

describe('ministry-cells-hats', () => {
  it('defaults to highest rank (WSF lead pastor over cell minister)', () => {
    const hats = buildMinistryCellsHatOptions({
      userRoles: ['WSF_LEAD_PASTOR', 'CELL_MINISTER'],
      isWsfCommandCentreUser: true,
      isCellBranchWorkspaceUser: true,
      canAccessMinistryCells: true,
    });
    const top = defaultMinistryCellsHat(hats);
    expect(top?.id).toBe(MINISTRY_CELLS_HAT_WSF_COMMAND);
    expect(top?.href).toBe('/dashboard/wsf');
  });

  it('prefers zonal over cell minister', () => {
    const hats = buildMinistryCellsHatOptions({
      userRoles: ['WSF_ZONAL_MINISTER', 'CELL_MINISTER'],
      isCellBranchWorkspaceUser: true,
      canAccessMinistryCells: true,
    });
    expect(defaultMinistryCellsHat(hats)?.id).toBe(MINISTRY_CELLS_HAT_HUB);
  });

  it('labels WSF command hat as WSF Secretary for WSF_ADMIN', () => {
    const hats = buildMinistryCellsHatOptions({
      userRoles: ['WSF_ADMIN'],
      isWsfCommandCentreUser: true,
    });
    expect(hats[0]?.label).toBe('WSF Secretary');
  });

  it('includes all applicable hats for the switcher', () => {
    const hats = buildMinistryCellsHatOptions({
      userRoles: ['WSF_ADMIN', 'WSF_ZONAL_MINISTER', 'CELL_MINISTER'],
      isWsfCommandCentreUser: true,
      isCellBranchWorkspaceUser: true,
      canAccessMinistryCells: true,
    });
    expect(hats.map((h) => h.id)).toEqual([
      MINISTRY_CELLS_HAT_WSF_COMMAND,
      MINISTRY_CELLS_HAT_HUB,
      MINISTRY_CELLS_HAT_CELL_MINISTER,
    ]);
  });
});