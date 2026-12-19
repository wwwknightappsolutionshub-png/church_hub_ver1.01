'use client';

import { useMemo, useRef, useState } from 'react';
import type { CellOrgSetupWizardDraft, CellOrgSetupWizardNode } from '@church-hub/shared-types';
import { GripVertical, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  WIZARD_CELL_BRANCH_DRAG_MIME,
  WIZARD_ORG_NODE_DRAG_MIME,
  assignBranchToWizardZone,
  buildWizardOrgTree,
  canReparentWizardNodeOnto,
  enabledFromWizardLadder,
  reparentWizardNode,
  type WizardTreeNode,
} from '@/lib/cell-org-wizard-tree.util';
import { isLevelEnabled } from '@/lib/cell-org-setup-wizard.util';
import { cn } from '@/lib/utils';

type BranchSummary = { id: string; name: string; postcode?: string | null };

const LEVEL_THEME: Record<
  CellOrgSetupWizardNode['levelKey'],
  { card: string; badge: string; label: string }
> = {
  province: {
    card: 'border-violet-300/80 bg-gradient-to-br from-violet-50 to-violet-100/80 dark:from-violet-950/50 dark:to-violet-900/20 dark:border-violet-600',
    badge: 'bg-violet-600 text-white',
    label: 'Province',
  },
  district: {
    card: 'border-sky-300/80 bg-gradient-to-br from-sky-50 to-sky-100/70 dark:from-sky-950/40 dark:to-sky-900/15 dark:border-sky-600',
    badge: 'bg-sky-600 text-white',
    label: 'District',
  },
  zone: {
    card: 'border-emerald-300/80 bg-gradient-to-br from-emerald-50 to-emerald-100/70 dark:from-emerald-950/40 dark:to-emerald-900/15 dark:border-emerald-600',
    badge: 'bg-emerald-600 text-white',
    label: 'Zone',
  },
};

type DragPayload =
  | { kind: 'node'; clientKey: string }
  | { kind: 'branch'; branchId: string };

export function CellOrgWizardReviewTree({
  draft,
  branches,
  levelLabels,
  busy,
  onSaveNodes,
}: {
  draft: CellOrgSetupWizardDraft;
  branches: BranchSummary[];
  levelLabels: { province: string; district: string; zone: string };
  busy: boolean;
  onSaveNodes: (nodes: CellOrgSetupWizardNode[]) => Promise<void>;
}) {
  const enabled = useMemo(() => enabledFromWizardLadder(draft.ladder.levels), [draft.ladder.levels]);
  const roots = useMemo(() => buildWizardOrgTree(draft.nodes), [draft.nodes]);
  const nodesByKey = useMemo(
    () => new Map(draft.nodes.map((n) => [n.clientKey, n])),
    [draft.nodes],
  );
  const branchById = useMemo(() => new Map(branches.map((b) => [b.id, b])), [branches]);

  const assigned = useMemo(() => {
    const set = new Set<string>();
    for (const n of draft.nodes) {
      if (n.levelKey === 'zone') {
        for (const id of n.branchIds ?? []) set.add(id);
      }
    }
    return set;
  }, [draft.nodes]);

  const unmapped = useMemo(
    () => branches.filter((b) => !assigned.has(b.id)),
    [branches, assigned],
  );

  const dragRef = useRef<DragPayload | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [localBusy, setLocalBusy] = useState(false);

  const blocked = busy || localBusy;
  const zonesEnabled = isLevelEnabled(draft, 'zone');

  const labelForLevel = (key: CellOrgSetupWizardNode['levelKey']) => {
    if (key === 'province') return levelLabels.province;
    if (key === 'district') return levelLabels.district;
    return levelLabels.zone;
  };

  const clearDrag = () => {
    dragRef.current = null;
    setDropKey(null);
  };

  const acceptDrop = (target: CellOrgSetupWizardNode) => {
    const payload = dragRef.current;
    if (!payload) return false;
    if (payload.kind === 'node') {
      const dragged = nodesByKey.get(payload.clientKey);
      return dragged ? canReparentWizardNodeOnto(dragged, target, draft.nodes, enabled) : false;
    }
    return target.levelKey === 'zone';
  };

  const applyDrop = async (target: CellOrgSetupWizardNode) => {
    const payload = dragRef.current;
    if (!payload) {
      clearDrag();
      return;
    }
    const allowed = acceptDrop(target);
    clearDrag();
    if (!allowed) return;

    let next = draft.nodes;
    if (payload.kind === 'node') {
      next = reparentWizardNode(draft.nodes, payload.clientKey, target.clientKey);
    } else {
      next = assignBranchToWizardZone(draft.nodes, target.clientKey, payload.branchId);
    }

    setLocalBusy(true);
    try {
      await onSaveNodes(next);
      toast.success(payload.kind === 'node' ? 'Unit moved in preview tree' : 'Cell assigned to zone');
    } catch {
      // Parent save handler already surfaces API errors.
    } finally {
      setLocalBusy(false);
    }
  };

  return (
    <div className="relative space-y-4" data-testid="cell-org-wizard-review-tree">
      {blocked ? (
        <div className="absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-background/50">
          <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
        </div>
      ) : null}

      <p className="text-sm text-muted-foreground">
        Drag districts and zones onto a valid parent.
        {zonesEnabled
          ? ' Drag cells onto a zone to map them, or between zones to reassign.'
          : ' Cell mapping appears when zones are enabled on the ladder.'}{' '}
        Publish when the tree matches your church.
      </p>

      <div className="flex flex-wrap gap-2 text-xs">
        <span className={cn('rounded-full px-2.5 py-1 font-medium', LEVEL_THEME.province.badge)}>
          {levelLabels.province}
        </span>
        <span className={cn('rounded-full px-2.5 py-1 font-medium', LEVEL_THEME.district.badge)}>
          {levelLabels.district}
        </span>
        <span className={cn('rounded-full px-2.5 py-1 font-medium', LEVEL_THEME.zone.badge)}>
          {levelLabels.zone}
        </span>
        <span className="rounded-full bg-amber-500 px-2.5 py-1 font-medium text-white">Cells</span>
      </div>

      <div
        className="min-h-[12rem] rounded-xl border border-border/80 bg-muted/20 p-4"
        role="region"
        aria-label="Org structure preview tree"
      >
        {roots.length === 0 ? (
          <p className="text-sm text-muted-foreground">No org units to preview yet.</p>
        ) : (
          <div className="flex flex-col gap-6 lg:flex-row lg:flex-wrap lg:items-start">
            {roots.map((root) => (
              <WizardTreeColumn
                key={root.clientKey}
                node={root}
                depth={0}
                dropKey={dropKey}
                blocked={blocked}
                labelForLevel={labelForLevel}
                branchById={branchById}
                nodesByKey={nodesByKey}
                onDragStartNode={(clientKey) => (e: React.DragEvent) => {
                  if (blocked) return;
                  dragRef.current = { kind: 'node', clientKey };
                  e.dataTransfer.setData(WIZARD_ORG_NODE_DRAG_MIME, clientKey);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragEnd={clearDrag}
                onDragOver={(target) => (e: React.DragEvent) => {
                  if (!acceptDrop(target)) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDropKey(target.clientKey);
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                  setDropKey(null);
                }}
                onDragStartBranch={(branchId) => (e: React.DragEvent) => {
                  if (blocked) return;
                  dragRef.current = { kind: 'branch', branchId };
                  e.dataTransfer.setData(WIZARD_CELL_BRANCH_DRAG_MIME, branchId);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDrop={(target) => async (e: React.DragEvent) => {
                  e.preventDefault();
                  await applyDrop(target);
                }}
              />
            ))}
          </div>
        )}
      </div>

      {zonesEnabled && unmapped.length > 0 ? (
        <div className="rounded-lg border border-dashed border-amber-300/80 bg-amber-50/80 p-3 dark:border-amber-700 dark:bg-amber-950/20">
          <p
            id="wizard-unmapped-cells-heading"
            className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-200"
          >
            Unmapped cells — drag onto a {levelLabels.zone.toLowerCase()}
          </p>
          <ul className="flex flex-wrap gap-2" aria-labelledby="wizard-unmapped-cells-heading">
            {unmapped.map((b) => (
              <li key={b.id}>
                <button
                  type="button"
                  draggable={!blocked}
                  onDragStart={(e) => {
                    if (blocked) return;
                    dragRef.current = { kind: 'branch', branchId: b.id };
                    e.dataTransfer.setData(WIZARD_CELL_BRANCH_DRAG_MIME, b.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragEnd={clearDrag}
                  className="inline-flex cursor-grab items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-950 shadow-sm active:cursor-grabbing dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-100"
                >
                  <GripVertical className="h-3 w-3 opacity-50" />
                  {b.name}
                  {b.postcode ? ` · ${b.postcode}` : ''}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : zonesEnabled ? (
        <p className="text-xs text-muted-foreground">All cells are assigned to a zone.</p>
      ) : null}
    </div>
  );
}

function WizardTreeColumn({
  node,
  depth,
  dropKey,
  blocked,
  labelForLevel,
  branchById,
  nodesByKey,
  onDragStartNode,
  onDragStartBranch,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
}: {
  node: WizardTreeNode;
  depth: number;
  dropKey: string | null;
  blocked: boolean;
  labelForLevel: (key: CellOrgSetupWizardNode['levelKey']) => string;
  branchById: Map<string, BranchSummary>;
  nodesByKey: Map<string, CellOrgSetupWizardNode>;
  onDragStartNode: (clientKey: string) => (e: React.DragEvent) => void;
  onDragStartBranch: (branchId: string) => (e: React.DragEvent) => void;
  onDragEnd: () => void;
  onDragOver: (target: CellOrgSetupWizardNode) => (e: React.DragEvent) => void;
  onDragLeave: (e: React.DragEvent) => void;
  onDrop: (target: CellOrgSetupWizardNode) => (e: React.DragEvent) => void;
}) {
  const theme = LEVEL_THEME[node.levelKey];
  const canDrag = node.levelKey !== 'province';
  const isDrop = dropKey === node.clientKey;
  const dragged = nodesByKey.get(node.clientKey)!;

  return (
    <div
      className={cn('min-w-[min(100%,16rem)] flex-1', depth > 0 && 'ml-3 border-l-2 border-border/60 pl-3')}
    >
      <div
        className={cn(
          'rounded-lg border-2 p-3 shadow-sm transition-shadow',
          theme.card,
          isDrop && 'ring-2 ring-primary ring-offset-2',
        )}
        onDragOver={onDragOver(dragged)}
        onDragLeave={onDragLeave}
        onDrop={onDrop(dragged)}
      >
        <div className="mb-2 flex items-start gap-2">
          {canDrag ? (
            <button
              type="button"
              draggable={!blocked}
              onDragStart={onDragStartNode(node.clientKey)}
              onDragEnd={onDragEnd}
              className="mt-0.5 shrink-0 cursor-grab rounded p-0.5 text-muted-foreground hover:bg-black/5 active:cursor-grabbing dark:hover:bg-white/10"
              title="Drag to re-parent"
              aria-label={`Drag ${node.name} to another parent`}
            >
              <GripVertical className="h-4 w-4" aria-hidden />
            </button>
          ) : (
            <span className="w-5" />
          )}
          <div className="min-w-0 flex-1">
            <span
              className={cn(
                'inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide',
                theme.badge,
              )}
            >
              {labelForLevel(node.levelKey)}
            </span>
            <p className="mt-1 font-heading text-sm font-semibold leading-tight text-foreground">
              {node.name}
            </p>
          </div>
        </div>

        {node.levelKey === 'zone' && (node.branchIds ?? []).length > 0 ? (
          <ul className="mb-2 flex flex-wrap gap-1.5">
            {(node.branchIds ?? []).map((bid) => {
              const b = branchById.get(bid);
              return (
                <li key={bid}>
                  <span
                    draggable={!blocked}
                    onDragStart={onDragStartBranch(bid)}
                    onDragEnd={onDragEnd}
                    className="inline-flex cursor-grab items-center gap-0.5 rounded-full border border-amber-300/90 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-950 active:cursor-grabbing dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100"
                    title="Drag to another zone"
                  >
                    <GripVertical className="h-3 w-3 opacity-40" aria-hidden />
                    {b?.name ?? bid.slice(0, 8)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : null}

        {node.children.length > 0 ? (
          <div className="mt-3 space-y-3">
            {node.children.map((child) => (
              <WizardTreeColumn
                key={child.clientKey}
                node={child}
                depth={depth + 1}
                dropKey={dropKey}
                blocked={blocked}
                labelForLevel={labelForLevel}
                branchById={branchById}
                nodesByKey={nodesByKey}
                onDragStartNode={onDragStartNode}
                onDragStartBranch={onDragStartBranch}
                onDragEnd={onDragEnd}
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}