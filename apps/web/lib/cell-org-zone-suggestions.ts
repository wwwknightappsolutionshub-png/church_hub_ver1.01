import type { CellOrgZoneSuggestionDto } from '@church-hub/shared-types';

export const CELL_ORG_ZONE_REASON_LABEL: Record<CellOrgZoneSuggestionDto['reason'], string> = {
  exact_reference_postcode: 'Exact zone reference postcode',
  nearest_reference_geography: 'Nearest zone by reference postcode',
};