import type {
  CellOrgLevelKey,
  CellOrgSetupWizardDraft,
  CellOrgSetupWizardNode,
} from '@church-hub/shared-types';
import { orgLadderHasEnabledLevel } from '@church-hub/shared-types';
import { expectedParentLevel, enabledOrgLevelKeys } from '@/lib/cell-org-drag.util';

export const WIZARD_ORG_NODE_DRAG_MIME = 'application/vnd.church-hub.wizard-org-node';
export const WIZARD_CELL_BRANCH_DRAG_MIME = 'application/vnd.church-hub.wizard-cell-branch';

export type WizardTreeNode = CellOrgSetupWizardNode & { children: WizardTreeNode[] };

export function buildWizardOrgTree(nodes: CellOrgSetupWizardNode[]): WizardTreeNode[] {
  const map = new Map<string, WizardTreeNode>(
    nodes.map((n) => [n.clientKey, { ...n, children: [] }]),
  );
  const roots: WizardTreeNode[] = [];
  for (const n of nodes) {
    const node = map.get(n.clientKey)!;
    if (n.parentClientKey && map.has(n.parentClientKey)) {
      map.get(n.parentClientKey)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const levelOrder: Record<CellOrgLevelKey, number> = { province: 0, district: 1, zone: 2 };
  const sortNodes = (list: WizardTreeNode[]) => {
    list.sort((a, b) => {
      const ld = levelOrder[a.levelKey] - levelOrder[b.levelKey];
      return ld !== 0 ? ld : a.name.localeCompare(b.name);
    });
    for (const child of list) sortNodes(child.children);
  };
  sortNodes(roots);
  return roots;
}

export function isWizardNodeDescendant(
  nodes: CellOrgSetupWizardNode[],
  ancestorClientKey: string,
  nodeClientKey: string,
): boolean {
  if (ancestorClientKey === nodeClientKey) return true;
  const byKey = new Map(nodes.map((n) => [n.clientKey, n]));
  let current = byKey.get(nodeClientKey);
  const seen = new Set<string>();
  while (current?.parentClientKey && !seen.has(current.clientKey)) {
    seen.add(current.clientKey);
    if (current.parentClientKey === ancestorClientKey) return true;
    current = byKey.get(current.parentClientKey);
  }
  return false;
}

export function canReparentWizardNodeOnto(
  dragged: CellOrgSetupWizardNode,
  target: CellOrgSetupWizardNode,
  nodes: CellOrgSetupWizardNode[],
  enabled: Set<CellOrgLevelKey>,
): boolean {
  if (dragged.clientKey === target.clientKey) return false;
  if (dragged.levelKey === 'province') return false;
  if (isWizardNodeDescendant(nodes, dragged.clientKey, target.clientKey)) return false;
  const wantParent = expectedParentLevel(dragged.levelKey, enabled);
  if (!wantParent) return false;
  return target.levelKey === wantParent;
}

export function reparentWizardNode(
  nodes: CellOrgSetupWizardNode[],
  draggedClientKey: string,
  newParentClientKey: string,
): CellOrgSetupWizardNode[] {
  return nodes.map((n) =>
    n.clientKey === draggedClientKey ? { ...n, parentClientKey: newParentClientKey } : n,
  );
}

/** Move a cell branch to a zone (removes from any other zone in the draft). */
export function assignBranchToWizardZone(
  nodes: CellOrgSetupWizardNode[],
  zoneClientKey: string,
  branchId: string,
): CellOrgSetupWizardNode[] {
  const zone = nodes.find((n) => n.clientKey === zoneClientKey);
  if (!zone || zone.levelKey !== 'zone') return nodes;
  return nodes.map((n) => {
    if (n.levelKey !== 'zone') return n;
    const ids = new Set(n.branchIds ?? []);
    if (n.clientKey === zoneClientKey) {
      ids.add(branchId);
      return { ...n, branchIds: [...ids] };
    }
    if (ids.delete(branchId)) {
      return { ...n, branchIds: [...ids] };
    }
    return n;
  });
}

export function enabledFromWizardLadder(
  levels: { key: CellOrgLevelKey; enabled: boolean }[],
): Set<CellOrgLevelKey> {
  return enabledOrgLevelKeys(levels);
}

/** Mirrors API draft structure checks for pre-publish UX (non-authoritative). */
export function getWizardDraftStructureIssues(draft: CellOrgSetupWizardDraft): string[] {
  const issues: string[] = [];
  if (!orgLadderHasEnabledLevel(draft.ladder)) {
    issues.push('Enable at least one org level before publishing.');
    return issues;
  }

  const enabled = enabledFromWizardLadder(draft.ladder.levels);
  const byKey = new Map(draft.nodes.map((n) => [n.clientKey, n]));

  if (!draft.nodes.length) {
    issues.push('Add org units on the wizard steps before publishing.');
    return issues;
  }

  for (const node of draft.nodes) {
    if (!enabled.has(node.levelKey)) {
      issues.push(`Remove or disable ${node.levelKey} units — that level is off in the ladder.`);
    }
    const expectedParent = expectedParentLevel(node.levelKey, enabled);
    if (node.levelKey === 'province' && node.parentClientKey) {
      issues.push('Province units cannot sit under another unit.');
    }
    if (expectedParent === null && node.levelKey !== 'province') {
      if (node.parentClientKey) {
        issues.push(
          `${node.name}: ${node.levelKey} must be top-level when it is the first enabled tier.`,
        );
      }
    } else if (expectedParent !== null) {
      if (!node.parentClientKey) {
        issues.push(`${node.name}: ${node.levelKey} needs a parent ${expectedParent}.`);
      } else {
        const parent = byKey.get(node.parentClientKey);
        if (!parent) {
          issues.push(`${node.name}: parent reference is missing from the draft.`);
        } else if (parent.levelKey !== expectedParent) {
          issues.push(`${node.name}: parent must be a ${expectedParent}, not ${parent.levelKey}.`);
        }
      }
    }
    if (node.branchIds?.length && node.levelKey !== 'zone') {
      issues.push(`${node.name}: only zones can list cell branches.`);
    }
  }

  const siblingNames = new Map<string, Set<string>>();
  for (const node of draft.nodes) {
    const parentKey = node.parentClientKey ?? '__root__';
    const set = siblingNames.get(parentKey) ?? new Set<string>();
    const lower = node.name.toLowerCase();
    if (set.has(lower)) {
      issues.push(`Duplicate name "${node.name}" under the same parent — rename one unit.`);
    }
    set.add(lower);
    siblingNames.set(parentKey, set);
  }

  const provinceEnabled = draft.ladder.levels.some((l) => l.key === 'province' && l.enabled);
  const provinceNodes = draft.nodes.filter((n) => n.levelKey === 'province');
  if (provinceEnabled) {
    if (!provinceNodes.length) {
      const label =
        draft.ladder.levels.find((l) => l.key === 'province')?.label ?? 'Province';
      issues.push(`Add at least one ${label}.`);
    }
    for (const node of provinceNodes) {
      if (!node.cellProvinceId && !node.leaderUserId) {
        issues.push(`Province "${node.name}" needs a leader (or an existing province link).`);
      }
    }
  } else if (provinceNodes.length > 0) {
    issues.push('Province level is disabled — remove province units from the draft.');
  }

  for (const level of draft.ladder.levels) {
    if (!level.enabled) continue;
    const count = draft.nodes.filter((n) => n.levelKey === level.key).length;
    if (count === 0) {
      issues.push(`Add at least one ${level.label} unit.`);
    }
  }

  const assignedBranches = new Set<string>();
  for (const zone of draft.nodes.filter((n) => n.levelKey === 'zone')) {
    for (const id of zone.branchIds ?? []) {
      if (assignedBranches.has(id)) {
        issues.push('A cell is assigned to more than one zone — fix mapping before publish.');
        break;
      }
      assignedBranches.add(id);
    }
  }

  return issues;
}