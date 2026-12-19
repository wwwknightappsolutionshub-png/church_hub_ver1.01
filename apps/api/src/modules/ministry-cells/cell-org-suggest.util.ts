import { normalizeUkPostcodeKey } from '@church-hub/shared-types';
import { haversineKm } from './cell-suggest.util';
import type { CellOrgZoneSuggestionDto } from '@church-hub/shared-types';

export type OrgUnitAnchorRow = {
  id: string;
  name: string;
  levelKey: 'district' | 'zone';
  referencePostcode: string | null;
};

export function rankOrgZoneSuggestions(input: {
  memberPostcode: string;
  units: OrgUnitAnchorRow[];
  coordsByPostcodeKey: Map<string, { lat: number; lng: number }>;
  maxSuggestions?: number;
}): CellOrgZoneSuggestionDto[] {
  const max = input.maxSuggestions ?? 6;
  const memberKey = normalizeUkPostcodeKey(input.memberPostcode);
  const zones = input.units.filter((u) => u.levelKey === 'zone');
  const districts = input.units.filter((u) => u.levelKey === 'district');
  const candidates = zones.length > 0 ? zones : districts;
  const out: CellOrgZoneSuggestionDto[] = [];
  const used = new Set<string>();

  const push = (
    unit: OrgUnitAnchorRow,
    reason: CellOrgZoneSuggestionDto['reason'],
    distanceKm: number | null,
  ) => {
    if (used.has(unit.id) || out.length >= max) return;
    used.add(unit.id);
    out.push({
      orgUnitId: unit.id,
      orgUnitName: unit.name,
      levelKey: unit.levelKey,
      referencePostcode: unit.referencePostcode,
      reason,
      distanceKm,
    });
  };

  for (const u of candidates) {
    if (!u.referencePostcode) continue;
    if (normalizeUkPostcodeKey(u.referencePostcode) === memberKey) {
      push(u, 'exact_reference_postcode', 0);
    }
  }

  const memberCoord = input.coordsByPostcodeKey.get(memberKey);
  if (memberCoord) {
    const byDistance: Array<{ unit: OrgUnitAnchorRow; km: number }> = [];
    for (const u of candidates) {
      if (!u.referencePostcode || used.has(u.id)) continue;
      const key = normalizeUkPostcodeKey(u.referencePostcode);
      const c = input.coordsByPostcodeKey.get(key);
      if (!c) continue;
      byDistance.push({ unit: u, km: haversineKm(memberCoord.lat, memberCoord.lng, c.lat, c.lng) });
    }
    byDistance.sort((a, b) => a.km - b.km);
    for (const row of byDistance) {
      push(row.unit, 'nearest_reference_geography', Math.round(row.km * 10) / 10);
      if (out.length >= max) break;
    }
  }

  return out;
}