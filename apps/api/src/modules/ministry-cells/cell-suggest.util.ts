import { cellPostcodeMatchesCoverage, normalizeUkPostcodeKey } from '@church-hub/shared-types';
import { findMatchingProvinceId } from './cell-province.util';
import type { CellBranchSuggestionDto, CellBranchSuggestionReason } from '@church-hub/shared-types';

export type BranchRow = {
  id: string;
  name: string;
  postcode: string | null;
  location: string | null;
  provinceId: string | null;
  provinceName: string | null;
};

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function rankCellBranchSuggestions(input: {
  memberPostcode: string;
  branches: BranchRow[];
  provinces: { id: string; postcodes: string[] }[];
  coordsByPostcodeKey: Map<string, { lat: number; lng: number }>;
  maxSuggestions?: number;
}): CellBranchSuggestionDto[] {
  const max = input.maxSuggestions ?? 8;
  const memberKey = normalizeUkPostcodeKey(input.memberPostcode);
  const suggestions: CellBranchSuggestionDto[] = [];
  const used = new Set<string>();

  const push = (
    branch: BranchRow,
    reason: CellBranchSuggestionReason,
    distanceKm: number | null,
  ) => {
    if (used.has(branch.id) || suggestions.length >= max) return;
    used.add(branch.id);
    suggestions.push({
      branchId: branch.id,
      branchName: branch.name,
      provinceName: branch.provinceName,
      location: branch.location,
      branchPostcode: branch.postcode,
      reason,
      distanceKm,
    });
  };

  for (const b of input.branches) {
    if (!b.postcode) continue;
    if (normalizeUkPostcodeKey(b.postcode) === memberKey) {
      push(b, 'exact_branch_postcode', 0);
    }
  }

  let provinceId: string | null = null;
  try {
    provinceId = findMatchingProvinceId(input.memberPostcode, input.provinces);
  } catch {
    provinceId = null;
  }
  if (provinceId) {
    for (const b of input.branches) {
      if (b.provinceId === provinceId) push(b, 'province_coverage', null);
    }
  } else {
    for (const b of input.branches) {
      if (!b.postcode || !b.provinceId) continue;
      const prov = input.provinces.find((p) => p.id === b.provinceId);
      if (prov && cellPostcodeMatchesCoverage(input.memberPostcode, prov.postcodes)) {
        push(b, 'province_coverage', null);
      }
    }
  }

  const memberCoord = input.coordsByPostcodeKey.get(memberKey);
  if (memberCoord) {
    const byDistance: Array<{ branch: BranchRow; km: number }> = [];
    for (const b of input.branches) {
      if (!b.postcode || used.has(b.id)) continue;
      const key = normalizeUkPostcodeKey(b.postcode);
      const c = input.coordsByPostcodeKey.get(key);
      if (!c) continue;
      byDistance.push({ branch: b, km: haversineKm(memberCoord.lat, memberCoord.lng, c.lat, c.lng) });
    }
    byDistance.sort((a, b) => a.km - b.km);
    for (const row of byDistance) {
      push(row.branch, 'nearest_geography', Math.round(row.km * 10) / 10);
      if (suggestions.length >= max) break;
    }
  }

  return suggestions;
}