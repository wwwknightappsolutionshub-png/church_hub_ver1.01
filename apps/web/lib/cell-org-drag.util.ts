import type { CellOrgLevelKey, CellOrgUnitDto } from '@church-hub/shared-types';

export const CELL_ORG_UNIT_DRAG_MIME = 'application/vnd.church-hub.org-unit';
export const CELL_BRANCH_DRAG_MIME = 'application/vnd.church-hub.cell-branch';

export function enabledOrgLevelKeys(
  levels: { key: CellOrgLevelKey; enabled: boolean }[],
): Set<CellOrgLevelKey> {
  return new Set(levels.filter((l) => l.enabled).map((l) => l.key));
}

export function expectedParentLevel(
  child: CellOrgLevelKey,
  enabled: Set<CellOrgLevelKey>,
): CellOrgLevelKey | null {
  if (child === 'province') return null;
  if (child === 'district') return enabled.has('province') ? 'province' : null;
  if (child === 'zone') {
    if (enabled.has('district')) return 'district';
    if (enabled.has('province')) return 'province';
  }
  return null;
}

export function isOrgUnitDescendant(
  units: CellOrgUnitDto[],
  ancestorId: string,
  nodeId: string,
): boolean {
  if (ancestorId === nodeId) return true;
  const byId = new Map(units.map((u) => [u.id, u]));
  let current = byId.get(nodeId);
  const seen = new Set<string>();
  while (current?.parentId && !seen.has(current.id)) {
    seen.add(current.id);
    if (current.parentId === ancestorId) return true;
    current = byId.get(current.parentId);
  }
  return false;
}

export function canReparentOrgUnitOnto(
  dragged: CellOrgUnitDto,
  target: CellOrgUnitDto,
  units: CellOrgUnitDto[],
  enabled: Set<CellOrgLevelKey>,
): boolean {
  if (dragged.id === target.id) return false;
  if (dragged.levelKey === 'province') return false;
  if (isOrgUnitDescendant(units, dragged.id, target.id)) return false;
  const wantParent = expectedParentLevel(dragged.levelKey, enabled);
  return !!wantParent && target.levelKey === wantParent;
}

export type OrgTreeNode = CellOrgUnitDto & { children: OrgTreeNode[] };

export function buildOrgUnitTree(units: CellOrgUnitDto[]): OrgTreeNode[] {
  const nodes = new Map<string, OrgTreeNode>(
    units.map((u) => [u.id, { ...u, children: [] }]),
  );
  const roots: OrgTreeNode[] = [];
  for (const u of units) {
    const node = nodes.get(u.id)!;
    if (u.parentId && nodes.has(u.parentId)) {
      nodes.get(u.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const levelOrder: Record<CellOrgLevelKey, number> = { province: 0, district: 1, zone: 2 };
  const sortNodes = (list: OrgTreeNode[]) => {
    list.sort((a, b) => {
      const ld = levelOrder[a.levelKey] - levelOrder[b.levelKey];
      return ld !== 0 ? ld : a.name.localeCompare(b.name);
    });
    for (const n of list) sortNodes(n.children);
  };
  sortNodes(roots);
  return roots;
}