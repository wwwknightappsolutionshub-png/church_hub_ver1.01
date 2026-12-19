import { rankOrgZoneSuggestions } from './cell-org-suggest.util';

describe('rankOrgZoneSuggestions', () => {
  const coords = new Map<string, { lat: number; lng: number }>([
    ['N11AA', { lat: 51.54, lng: -0.1 }],
    ['E20AA', { lat: 51.5, lng: -0.12 }],
    ['SW1A1AA', { lat: 51.501, lng: -0.141 }],
  ]);

  it('prefers exact reference postcode match', () => {
    const rows = rankOrgZoneSuggestions({
      memberPostcode: 'N1 1AA',
      units: [
        { id: 'z1', name: 'North', levelKey: 'zone', referencePostcode: 'N1 1AA' },
        { id: 'z2', name: 'East', levelKey: 'zone', referencePostcode: 'E2 0AA' },
      ],
      coordsByPostcodeKey: coords,
    });
    expect(rows[0]?.orgUnitId).toBe('z1');
    expect(rows[0]?.reason).toBe('exact_reference_postcode');
  });

  it('falls back to nearest geography among zones', () => {
    const rows = rankOrgZoneSuggestions({
      memberPostcode: 'N1 1AA',
      units: [
        { id: 'z2', name: 'East', levelKey: 'zone', referencePostcode: 'E2 0AA' },
        { id: 'z3', name: 'West', levelKey: 'zone', referencePostcode: 'SW1A 1AA' },
      ],
      coordsByPostcodeKey: coords,
    });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.reason).toBe('nearest_reference_geography');
  });
});