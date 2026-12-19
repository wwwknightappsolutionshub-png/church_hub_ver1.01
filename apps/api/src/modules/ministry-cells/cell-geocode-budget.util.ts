export const GEOCODE_SHARED_TTL_SEC = 7 * 24 * 60 * 60;
export const GEOCODE_BUDGET_WINDOW_SEC = 60 * 60;
export const MAX_GEOCODE_LOOKUPS_PER_CHURCH_PER_HOUR = 200;
export const MAX_SUGGEST_GEOCODE_MISSES_PER_REQUEST = 25;

export function geocodeSharedCacheKey(postcodeKey: string) {
  return `cell-map:geocode:v1:${postcodeKey}`;
}

export function geocodeBudgetKey(churchId: string) {
  return `cell-map:geo-budget:${churchId}`;
}