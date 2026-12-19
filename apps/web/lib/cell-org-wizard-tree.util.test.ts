import { describe, expect, it } from 'vitest';
import type { CellOrgSetupWizardNode } from '@church-hub/shared-types';
import {
  assignBranchToWizardZone,
  buildWizardOrgTree,
  canReparentWizardNodeOnto,
  enabledFromWizardLadder,
  getWizardDraftStructureIssues,
  reparentWizardNode,
} from '@/lib/cell-org-wizard-tree.util';

const ladder = [
  { key: 'province' as const, label: 'Province', enabled: true },
  { key: 'district' as const, label: 'District', enabled: true },
  { key: 'zone' as const, label: 'Zone', enabled: true },
];

const nodes: CellOrgSetupWizardNode[] = [
  {
    clientKey: 'p1',
    levelKey: 'province',
    name: 'Province One',
    parentClientKey: null,
    branchIds: [],
  },
  {
    clientKey: 'd1',
    levelKey: 'district',
    name: 'District One',
    parentClientKey: 'p1',
    branchIds: [],
  },
  {
    clientKey: 'z1',
    levelKey: 'zone',
    name: 'Zone A',
    parentClientKey: 'd1',
    branchIds: ['b1'],
  },
];

describe('cell-org-wizard-tree.util', () => {
  it('builds a nested wizard tree', () => {
    const roots = buildWizardOrgTree(nodes);
    expect(roots).toHaveLength(1);
    expect(roots[0].children[0].children[0].name).toBe('Zone A');
  });

  it('reparents a district onto a province', () => {
    const next = reparentWizardNode(nodes, 'd1', 'p1');
    expect(next.find((n) => n.clientKey === 'd1')?.parentClientKey).toBe('p1');
  });

  it('moves a branch between zones', () => {
    const withTwoZones: CellOrgSetupWizardNode[] = [
      ...nodes,
      {
        clientKey: 'z2',
        levelKey: 'zone',
        name: 'Zone B',
        parentClientKey: 'd1',
        branchIds: [],
      },
    ];
    const next = assignBranchToWizardZone(withTwoZones, 'z2', 'b1');
    expect(next.find((n) => n.clientKey === 'z1')?.branchIds).toEqual([]);
    expect(next.find((n) => n.clientKey === 'z2')?.branchIds).toEqual(['b1']);
  });

  it('blocks reparent onto descendants', () => {
    const enabled = enabledFromWizardLadder(ladder);
    const district = nodes[1]!;
    const zone = nodes[2]!;
    expect(canReparentWizardNodeOnto(district, zone, nodes, enabled)).toBe(false);
  });

  it('ignores assignBranch when target is not a zone', () => {
    const next = assignBranchToWizardZone(nodes, 'd1', 'b1');
    expect(next).toEqual(nodes);
  });

  it('flags invalid parent level before publish', () => {
    const badDraft = {
      version: 2 as const,
      ladder: { levels: ladder },
      nodes: [
        ...nodes,
        {
          clientKey: 'z2',
          levelKey: 'zone' as const,
          name: 'Zone Bad',
          parentClientKey: 'p1',
          branchIds: [],
        },
      ],
    };
    const issues = getWizardDraftStructureIssues(badDraft);
    expect(issues.some((m) => m.includes('parent must be a district'))).toBe(true);
  });
});