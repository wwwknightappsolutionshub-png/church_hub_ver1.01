import { describe, expect, it } from 'vitest';
import type { CellOrgUnitDto } from '@church-hub/shared-types';
import {
  buildOrgUnitTree,
  canReparentOrgUnitOnto,
  enabledOrgLevelKeys,
  isOrgUnitDescendant,
} from '@/lib/cell-org-drag.util';

const ladder = [
  { key: 'province' as const, label: 'Province', enabled: true },
  { key: 'district' as const, label: 'District', enabled: true },
  { key: 'zone' as const, label: 'Zone', enabled: true },
];

const units: CellOrgUnitDto[] = [
  {
    id: 'prov',
    levelKey: 'province',
    name: 'P',
    parentId: null,
    leaderUserId: null,
    cellProvinceId: 'cp1',
    referencePostcode: null,
    assistantUserIds: [],
    childIds: ['dist'],
    branchIds: [],
  },
  {
    id: 'dist',
    levelKey: 'district',
    name: 'D',
    parentId: 'prov',
    leaderUserId: null,
    cellProvinceId: null,
    referencePostcode: null,
    assistantUserIds: [],
    childIds: ['zone'],
    branchIds: [],
  },
  {
    id: 'zone',
    levelKey: 'zone',
    name: 'Z',
    parentId: 'dist',
    leaderUserId: null,
    cellProvinceId: null,
    referencePostcode: null,
    assistantUserIds: [],
    childIds: [],
    branchIds: ['b1'],
  },
];

describe('cell-org-drag.util', () => {
  it('detects descendant relationships', () => {
    expect(isOrgUnitDescendant(units, 'prov', 'zone')).toBe(true);
    expect(isOrgUnitDescendant(units, 'zone', 'prov')).toBe(false);
  });

  it('allows reparent zone onto province when district disabled in ladder', () => {
    const enabled = enabledOrgLevelKeys([
      ladder[0],
      { ...ladder[1], enabled: false },
      ladder[2],
    ]);
    const zoneDirect = {
      ...units[2],
      parentId: 'prov',
    };
    expect(
      canReparentOrgUnitOnto(zoneDirect, units[0], [units[0], zoneDirect], enabled),
    ).toBe(true);
  });

  it('blocks reparent onto a descendant', () => {
    const enabled = enabledOrgLevelKeys(ladder);
    expect(canReparentOrgUnitOnto(units[1], units[2], units, enabled)).toBe(false);
  });

  it('builds a sorted tree', () => {
    const roots = buildOrgUnitTree(units);
    expect(roots).toHaveLength(1);
    expect(roots[0].children[0].id).toBe('dist');
    expect(roots[0].children[0].children[0].id).toBe('zone');
  });
});