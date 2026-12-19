import type {
  CellOrgLevelKey,
  CellOrgSetupWizardDraft,
  CellOrgSetupWizardNode,
} from '@church-hub/shared-types';
import { orgLadderHasEnabledLevel } from '@church-hub/shared-types';

export const ORG_SETUP_WIZARD_STEPS = [
  { id: 'ladder', label: 'Ladder & naming' },
  { id: 'provinces', label: 'Provinces' },
  { id: 'districts', label: 'Districts', level: 'district' as const },
  { id: 'zones', label: 'Zones', level: 'zone' as const },
  { id: 'leaders', label: 'Leaders' },
  { id: 'cells', label: 'Map cells', level: 'zone' as const },
  { id: 'review', label: 'Review & publish' },
] as const;

export function newWizardClientKey(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function isLevelEnabled(
  draft: CellOrgSetupWizardDraft,
  level: CellOrgLevelKey,
): boolean {
  return draft.ladder.levels.some((row) => row.key === level && row.enabled);
}

export function activeWizardStepIndices(draft: CellOrgSetupWizardDraft): number[] {
  const indices: number[] = [];
  ORG_SETUP_WIZARD_STEPS.forEach((step, index) => {
    if (step.id === 'provinces') {
      if (isLevelEnabled(draft, 'province')) indices.push(index);
      return;
    }
    if (!('level' in step)) {
      if (step.id === 'leaders' && !orgLadderHasEnabledLevel(draft.ladder)) {
        return;
      }
      indices.push(index);
      return;
    }
    if (isLevelEnabled(draft, step.level)) indices.push(index);
  });
  return indices;
}

/** Parents under which new district/zone rows are added in the setup wizard. */
export function orgWizardChildParents(
  draft: CellOrgSetupWizardDraft,
  level: 'district' | 'zone',
): CellOrgSetupWizardNode[] {
  if (level === 'district') {
    if (isLevelEnabled(draft, 'province')) {
      return nodesOfLevel(draft.nodes, 'province');
    }
    return [];
  }
  return zoneParentCandidates(draft);
}

export function orgWizardCanAddRootNode(
  draft: CellOrgSetupWizardDraft,
  level: 'district' | 'zone',
): boolean {
  if (level === 'district') {
    return isLevelEnabled(draft, 'district') && !isLevelEnabled(draft, 'province');
  }
  if (level === 'zone') {
    return (
      isLevelEnabled(draft, 'zone') &&
      !isLevelEnabled(draft, 'district') &&
      !isLevelEnabled(draft, 'province')
    );
  }
  return false;
}

export function nodesOfLevel(
  nodes: CellOrgSetupWizardNode[],
  level: CellOrgLevelKey,
): CellOrgSetupWizardNode[] {
  return nodes.filter((n) => n.levelKey === level);
}

export function childNodes(
  nodes: CellOrgSetupWizardNode[],
  parentClientKey: string,
): CellOrgSetupWizardNode[] {
  return nodes.filter((n) => n.parentClientKey === parentClientKey);
}

export function zoneParentCandidates(
  draft: CellOrgSetupWizardDraft,
): CellOrgSetupWizardNode[] {
  const districts = nodesOfLevel(draft.nodes, 'district');
  if (isLevelEnabled(draft, 'district') && districts.length > 0) {
    return districts;
  }
  return nodesOfLevel(draft.nodes, 'province');
}