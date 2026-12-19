import { describe, expect, it } from 'vitest';
import { isOrgStructureReadyForMinisterLevel } from '@/lib/org-structure-ready';

describe('isOrgStructureReadyForMinisterLevel', () => {
  it('returns false when hierarchy is disabled', () => {
    expect(
      isOrgStructureReadyForMinisterLevel('district', false, [{ levelKey: 'district' }]),
    ).toBe(false);
  });

  it('requires matching level units', () => {
    const units = [{ levelKey: 'province' as const }, { levelKey: 'zone' as const }];
    expect(isOrgStructureReadyForMinisterLevel('district', true, units)).toBe(false);
    expect(
      isOrgStructureReadyForMinisterLevel('district', true, [...units, { levelKey: 'district' }]),
    ).toBe(true);
  });
});