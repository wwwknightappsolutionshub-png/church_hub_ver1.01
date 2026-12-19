'use client';

import { useMemo, useRef, useState } from 'react';
import type { CellOrgLevelKey, CellOrgTreeDto, CellOrgUnitDto } from '@church-hub/shared-types';
import { GripVertical, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import {
  CELL_BRANCH_DRAG_MIME,
  CELL_ORG_UNIT_DRAG_MIME,
  buildOrgUnitTree,
  canReparentOrgUnitOnto,
  enabledOrgLevelKeys,
  type OrgTreeNode,
} from '@/lib/cell-org-drag.util';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { BranchRow } from '@/components/ministry-cells/types';
import { cellBranchChipClass, orgLevelRowClass, orgLevelLabelClass } from '@/lib/cell-org-level-styles';

type Props = {
  tree: CellOrgTreeDto;
  branches: BranchRow[];
  onStructureChanged: () => Promise<void>;
};

function branchNameById(branches: BranchRow[], id: string) {
  return branches.find((b) => b.id === id)?.name ?? id.slice(0, 8);
}

function OrgTreeRow({
  node,
  units,
  enabled,
  branches,
  busy,
  dropHighlightId,
  onDragStartUnit,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
}: {
  node: OrgTreeNode;
  units: CellOrgUnitDto[];
  enabled: Set<CellOrgLevelKey>;
  branches: BranchRow[];
  busy: boolean;
  dropHighlightId: string | null;
  onDragStartUnit: (unit: CellOrgUnitDto) => (e: React.DragEvent) => void;
  onDragEnd: () => void;
  onDragOver: (target: CellOrgUnitDto) => (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (target: CellOrgUnitDto) => (e: React.DragEvent) => void;
}) {
  const isZone = node.levelKey === 'zone';
  const canDrag = node.levelKey !== 'province';
  const highlight = dropHighlightId === node.id;

  return (
    <li className="list-none">
      <div
        className={`flex flex-wrap items-center gap-2 rounded-md border px-2 py-1.5 text-sm ${
          highlight ? 'border-primary bg-primary/5 ring-2 ring-primary/30' : orgLevelRowClass(node.levelKey)
        }`}
        onDragOver={onDragOver(node)}
        onDragLeave={onDragLeave}
        onDrop={onDrop(node)}
      >
        {canDrag ? (
          <span
            draggable={!busy}
            onDragStart={onDragStartUnit(node)}
            onDragEnd={onDragEnd}
            className="cursor-grab text-muted-foreground active:cursor-grabbing"
            title="Drag to re-parent under another unit"
          >
            <GripVertical className="h-4 w-4" aria-hidden />
          </span>
        ) : (
          <span className="w-4" />
        )}
        <span className={cn('font-semibold capitalize', orgLevelLabelClass(node.levelKey))}>
          {node.levelKey}
        </span>
        <span className="font-medium">{node.name}</span>
        {isZone && node.branchIds.length > 0
          ? node.branchIds.map((id) => (
              <span
                key={id}
                className={cn(
                  'rounded-md border px-1.5 py-0.5 text-xs font-medium',
                  cellBranchChipClass,
                )}
              >
                {branchNameById(branches, id)}
              </span>
            ))
          : null}
      </div>
      {node.children.length > 0 && (
        <ul className="ml-4 mt-1 space-y-1 border-l border-dashed border-border pl-3">
          {node.children.map((child) => (
            <OrgTreeRow
              key={child.id}
              node={child}
              units={units}
              enabled={enabled}
              branches={branches}
              busy={busy}
              dropHighlightId={dropHighlightId}
              onDragStartUnit={onDragStartUnit}
              onDragEnd={onDragEnd}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

type DragPayload = { kind: 'unit'; unitId: string } | { kind: 'branch'; branchId: string };

export function CellOrgDragDropBoard({ tree, branches, onStructureChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [dropHighlightId, setDropHighlightId] = useState<string | null>(null);
  const dragPayload = useRef<DragPayload | null>(null);
  const units = tree.units;
  const enabled = useMemo(() => enabledOrgLevelKeys(tree.ladder.levels), [tree.ladder.levels]);
  const roots = useMemo(() => buildOrgUnitTree(units), [units]);

  const unmappedBranches = useMemo(
    () => branches.filter((b) => !b.zoneOrgUnitId),
    [branches],
  );

  const clearDrag = () => {
    dragPayload.current = null;
  };

  const onDragStartUnit = (unit: CellOrgUnitDto) => (e: React.DragEvent) => {
    if (unit.levelKey === 'province') return;
    dragPayload.current = { kind: 'unit', unitId: unit.id };
    e.dataTransfer.setData(CELL_ORG_UNIT_DRAG_MIME, unit.id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const onDragStartBranch = (branchId: string) => (e: React.DragEvent) => {
    dragPayload.current = { kind: 'branch', branchId };
    e.dataTransfer.setData(CELL_BRANCH_DRAG_MIME, branchId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const acceptDrop = (target: CellOrgUnitDto) => {
    const payload = dragPayload.current;
    if (!payload) return false;
    if (payload.kind === 'unit') {
      const dragged = units.find((u) => u.id === payload.unitId);
      return dragged ? canReparentOrgUnitOnto(dragged, target, units, enabled) : false;
    }
    return target.levelKey === 'zone';
  };

  const onDragOver = (target: CellOrgUnitDto) => (e: React.DragEvent) => {
    if (!acceptDrop(target)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDropHighlightId(target.id);
  };

  const onDrop = (target: CellOrgUnitDto) => async (e: React.DragEvent) => {
    e.preventDefault();
    setDropHighlightId(null);
    const payload = dragPayload.current;
    clearDrag();
    if (!payload || !acceptDrop(target)) return;

    setBusy(true);
    try {
      if (payload.kind === 'unit') {
        await api.post(`/ministry-cells/org-hierarchy/units/${payload.unitId}/reparent`, {
          parentId: target.id,
        });
        toast.success('Org unit moved');
      } else {
        await api.post(
          `/ministry-cells/org-hierarchy/zones/${target.id}/branches/${payload.branchId}`,
        );
        toast.success('Cell assigned to zone');
      }
      await onStructureChanged();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not apply structure change'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Current Structural Board</CardTitle>
        <CardDescription>
          Drag districts or zones onto a valid parent, or drag unmapped cells onto a zone. Changes
          apply immediately.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="relative">
          {busy && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-md bg-background/60">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
          <ul className="space-y-1">
            {roots.map((root) => (
              <OrgTreeRow
                key={root.id}
                node={root}
                units={units}
                enabled={enabled}
                branches={branches}
                busy={busy}
                dropHighlightId={dropHighlightId}
                onDragStartUnit={onDragStartUnit}
                onDragEnd={clearDrag}
                onDragOver={onDragOver}
                onDragLeave={() => setDropHighlightId(null)}
                onDrop={onDrop}
              />
            ))}
          </ul>
        </div>

        <div className="border-t border-border pt-4">
          <p className="mb-2 text-sm font-medium">Unmapped cells</p>
          {unmappedBranches.length === 0 ? (
            <p className="text-sm text-muted-foreground">All cells are assigned to a zone.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {unmappedBranches.map((b) => (
                <li key={b.id}>
                  <span
                    draggable={!busy}
                    onDragStart={onDragStartBranch(b.id)}
                    onDragEnd={clearDrag}
                    className={cn(
                      'inline-flex cursor-grab items-center gap-1 rounded-md border px-2 py-1 text-sm font-medium active:cursor-grabbing',
                      cellBranchChipClass,
                    )}
                  >
                    <GripVertical className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                    {b.name}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}