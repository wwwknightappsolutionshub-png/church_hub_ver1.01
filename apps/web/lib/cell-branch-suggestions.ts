import type { CellBranchSuggestionsResponse } from '@church-hub/shared-types';
import { api } from '@/lib/api';
import { isLikelyUkPostcode, UK_POSTCODE_REGEX } from '@church-hub/shared-types';

export function isValidUkPostcodeForSuggest(value: string): boolean {
  const t = value.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!isLikelyUkPostcode(t)) return false;
  const spaced =
    t.length >= 5 && !t.includes(' ')
      ? `${t.slice(0, -3)} ${t.slice(-3)}`
      : t;
  return UK_POSTCODE_REGEX.test(spaced);
}

export async function fetchCellBranchSuggestions(
  postcode: string,
): Promise<CellBranchSuggestionsResponse | null> {
  const q = postcode.trim();
  if (!isValidUkPostcodeForSuggest(q)) return null;
  const { data } = await api.get<CellBranchSuggestionsResponse>(
    '/ministry-cells/suggest-branches',
    { params: { postcode: q } },
  );
  return data;
}

export const CELL_SUGGESTION_REASON_LABEL: Record<string, string> = {
  exact_branch_postcode: 'Same postcode as this cell',
  province_coverage: 'Matches your area (province coverage)',
  nearest_geography: 'Nearest cell by distance',
};