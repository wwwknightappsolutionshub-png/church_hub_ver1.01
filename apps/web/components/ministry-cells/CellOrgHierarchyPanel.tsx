'use client';

import { useEffect, useMemo, useState } from 'react';
import type { CellOrgLevelKey, CellOrgTreeDto, CellOrgUnitDto } from '@church-hub/shared-types';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { cn } from '@/lib/utils';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { BranchLeaderSelect } from '@/components/ministry-cells/BranchLeaderSelect';
import {
  CellPersonPicker,
  type CellPersonPickerAddNew,
  type CellPersonPickerSource,
} from '@/components/ministry-cells/CellPersonPicker';
import { orgLevelLabelClass, orgLevelRowClass } from '@/lib/cell-org-level-styles';
import { CellOrgDragDropBoard } from '@/components/ministry-cells/CellOrgDragDropBoard';
import { CellOrgSetupWizard } from '@/components/ministry-cells/CellOrgSetupWizard';
import type { BranchRow } from '@/components/ministry-cells/types';

type Props = {
  canConfigure: boolean;
  canReparent?: boolean;
  canDragDrop?: boolean;
  canRunSetupWizard?: boolean;
  branches?: BranchRow[];
  onBranchesChanged?: () => Promise<void>;
};

function leaderPickerForUnit(unit: CellOrgUnitDto): {
  source: CellPersonPickerSource;
  addNew: CellPersonPickerAddNew;
} {
  if (unit.levelKey === 'province') {
    return {
      source: { type: 'provincial' },
      addNew: 'provincial-minister',
    };
  }
  if (unit.levelKey === 'district') {
    return {
      source: { type: 'district', excludeOrgUnitId: unit.id },
      addNew: 'district-minister',
    };
  }
  return {
    source: { type: 'zone', excludeOrgUnitId: unit.id },
    addNew: 'zonal-minister',
  };
}

function OrgUnitEditor({
  unit,
  units,
  canConfigure,
  canReparent,
  canAssignLeaders,
  onSaved,
}: {
  unit: CellOrgUnitDto;
  units: CellOrgUnitDto[];
  canConfigure: boolean;
  canReparent: boolean;
  /** Hub staff and org configurers may set leaders; read-only viewers cannot. */
  canAssignLeaders: boolean;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(unit.name);
  const [leaderId, setLeaderId] = useState(unit.leaderUserId ?? '');
  const [assistantId, setAssistantId] = useState(unit.assistantUserIds[0] ?? '');
  const [parentId, setParentId] = useState(unit.parentId ?? '');
  const [referencePostcode, setReferencePostcode] = useState(unit.referencePostcode ?? '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(unit.name);
    setLeaderId(unit.leaderUserId ?? '');
    setAssistantId(unit.assistantUserIds[0] ?? '');
    setParentId(unit.parentId ?? '');
    setReferencePostcode(unit.referencePostcode ?? '');
  }, [unit]);

  const parentOptions = useMemo(() => {
    if (unit.levelKey === 'province') return [];
    const want: CellOrgLevelKey = unit.levelKey === 'zone' ? 'district' : 'province';
    const ladderHasDistrict = units.some((u) => u.levelKey === 'district');
    const parentLevel =
      unit.levelKey === 'zone' && !ladderHasDistrict ? ('province' as const) : want;
    return units.filter((u) => u.levelKey === parentLevel && u.id !== unit.id);
  }, [unit, units]);

  const save = async () => {
    setBusy(true);
    try {
      const assistantUserIds =
        unit.levelKey !== 'zone' && assistantId ? [assistantId] : unit.levelKey !== 'zone' ? [] : undefined;
      await api.patch(`/ministry-cells/org-hierarchy/units/${unit.id}`, {
        name: name.trim(),
        leaderUserId: leaderId || null,
        ...(unit.levelKey !== 'province'
          ? { referencePostcode: referencePostcode.trim() || null }
          : {}),
        ...(assistantUserIds !== undefined ? { assistantUserIds } : {}),
      });
      toast.success('Org unit saved');
      await onSaved();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not save org unit'));
    } finally {
      setBusy(false);
    }
  };

  const reparent = async () => {
    if (unit.levelKey === 'province' || !parentId) return;
    setBusy(true);
    try {
      await api.post(`/ministry-cells/org-hierarchy/units/${unit.id}/reparent`, {
        parentId,
      });
      toast.success('Org unit re-parented');
      await onSaved();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not re-parent'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!canConfigure) return;
    const confirmMessage =
      unit.levelKey === 'province'
        ? `Remove province "${unit.name}" and all districts and zones under it? Cells stay; zone assignments are cleared; province coverage is removed from the registry.`
        : `Remove this ${unit.levelKey} and any sub-units? Cells stay; zone assignments under removed zones are cleared.`;
    if (!confirm(confirmMessage)) {
      return;
    }
    setBusy(true);
    try {
      await api.delete(`/ministry-cells/org-hierarchy/units/${unit.id}`);
      toast.success('Org unit removed');
      await onSaved();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not remove org unit'));
    } finally {
      setBusy(false);
    }
  };

  const leaderPicker = leaderPickerForUnit(unit);

  return (
    <div className={cn('space-y-3 rounded-md border p-3', orgLevelRowClass(unit.levelKey))}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn('font-semibold capitalize', orgLevelLabelClass(unit.levelKey))}>
          {unit.levelKey}
        </span>
        {unit.branchIds.length > 0 && (
          <span className="text-xs text-muted-foreground">{unit.branchIds.length} cell(s)</span>
        )}
      </div>
      <div className="space-y-1">
        <Label>Name</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} disabled={busy} />
      </div>
      {unit.levelKey !== 'province' && (
        <div className="space-y-1">
          <Label>Reference postcode (UK)</Label>
          <Input
            value={referencePostcode}
            onChange={(e) => setReferencePostcode(e.target.value)}
            disabled={busy}
            placeholder="e.g. N1 1AA"
          />
        </div>
      )}
      <CellPersonPicker
        idPrefix={`org-unit-leader-${unit.id}`}
        label="Leader"
        value={leaderId}
        onChange={setLeaderId}
        disabled={busy || !canAssignLeaders}
        enabled={canAssignLeaders}
        source={leaderPicker.source}
        addNew={leaderPicker.addNew}
        fullWidth
        directoryModeLabel="From directory"
        addNewModeLabel="Add new"
      />
      {unit.levelKey !== 'zone' && (
        <BranchLeaderSelect
          label="Assistant (optional)"
          value={assistantId}
          onChange={setAssistantId}
          disabled={busy}
        />
      )}
      {unit.levelKey !== 'province' && parentOptions.length > 0 && canReparent && (
        <div className="space-y-1">
          <Label>Parent unit (re-parent)</Label>
          <Select value={parentId} onValueChange={setParentId}>
            <SelectTrigger>
              <SelectValue placeholder="Select parent" />
            </SelectTrigger>
            <SelectContent>
              {parentOptions.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name} ({p.levelKey})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || !parentId || parentId === unit.parentId}
            onClick={reparent}
          >
            Apply re-parent
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={save}>
          Save unit
        </Button>
        {canConfigure ? (
          <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => void remove()}>
            {unit.levelKey === 'province' ? 'Remove province' : 'Remove unit'}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function AddChildOrgUnit({
  parent,
  childLabel,
  onCreated,
}: {
  parent: CellOrgUnitDto;
  childLabel: string;
  onCreated: () => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [referencePostcode, setReferencePostcode] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await api.post('/ministry-cells/org-hierarchy/units', {
        parentId: parent.id,
        name: name.trim(),
        ...(referencePostcode.trim() ? { referencePostcode: referencePostcode.trim() } : {}),
      });
      toast.success(`${childLabel} added`);
      setName('');
      setReferencePostcode('');
      await onCreated();
    } catch (err) {
      toast.error(apiErrorMessage(err, `Could not add ${childLabel.toLowerCase()}`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 flex flex-wrap items-end gap-2 border-t border-dashed border-border pt-3">
      <div className="min-w-[140px] flex-1 space-y-1">
        <Label>New {childLabel} name</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} disabled={busy} />
      </div>
      <div className="min-w-[120px] space-y-1">
        <Label>Reference postcode</Label>
        <Input
          value={referencePostcode}
          onChange={(e) => setReferencePostcode(e.target.value)}
          disabled={busy}
          placeholder="Optional"
        />
      </div>
      <Button type="button" size="sm" disabled={busy || !name.trim()} onClick={submit}>
        + Add child
      </Button>
    </div>
  );
}

export function CellOrgHierarchyPanel({
  canConfigure,
  canReparent = canConfigure,
  canDragDrop = false,
  canRunSetupWizard = false,
  branches = [],
  onBranchesChanged,
}: Props) {
  const canAssignLeaders = canConfigure || canReparent;
  const { data, isLoading, refetch } = useApiQuery<CellOrgTreeDto>(
    ['ministry-cells', 'org-hierarchy'],
    '/ministry-cells/org-hierarchy',
  );
  const [busy, setBusy] = useState(false);
  const [ladderOpen, setLadderOpen] = useState(false);
  const [unitsOpen, setUnitsOpen] = useState(false);
  const [draftLevels, setDraftLevels] = useState<
    Array<{ key: CellOrgLevelKey; label: string; enabled: boolean }>
  >([]);

  useEffect(() => {
    if (data?.ladder.levels) setDraftLevels(data.ladder.levels);
  }, [data?.ladder.levels]);

  const ladder = draftLevels.length ? draftLevels : (data?.ladder.levels ?? []);
  const units = data?.units ?? [];
  const enabledKeys = new Set(ladder.filter((l) => l.enabled).map((l) => l.key));

  const childLabelFor = (unit: CellOrgUnitDto): string | null => {
    if (unit.levelKey === 'zone') return null;
    if (unit.levelKey === 'province') {
      if (enabledKeys.has('district')) return ladder.find((l) => l.key === 'district')?.label ?? 'District';
      if (enabledKeys.has('zone')) return ladder.find((l) => l.key === 'zone')?.label ?? 'Zone';
      return null;
    }
    if (unit.levelKey === 'district' && enabledKeys.has('zone')) {
      return ladder.find((l) => l.key === 'zone')?.label ?? 'Zone';
    }
    return null;
  };

  const saveLadder = async () => {
    if (!data) return;
    setBusy(true);
    try {
      await api.patch('/ministry-cells/org-hierarchy/ladder', { levels: ladder });
      toast.success('Org ladder saved');
      await refetch();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not save ladder'));
    } finally {
      setBusy(false);
    }
  };

  const proposeMigration = async () => {
    setBusy(true);
    try {
      await api.post('/ministry-cells/org-hierarchy/migration/propose');
      toast.success('Migration proposal created');
      await refetch();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not create proposal'));
    } finally {
      setBusy(false);
    }
  };

  const approveMigration = async () => {
    if (!data?.pendingMigrationId) return;
    setBusy(true);
    try {
      await api.post(
        `/ministry-cells/org-hierarchy/migration/${data.pendingMigrationId}/approve`,
      );
      toast.success('Org hierarchy enabled');
      await refetch();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not approve migration'));
    } finally {
      setBusy(false);
    }
  };

  const rejectMigration = async () => {
    if (!data?.pendingMigrationId) return;
    setBusy(true);
    try {
      await api.post(
        `/ministry-cells/org-hierarchy/migration/${data.pendingMigrationId}/reject`,
      );
      toast.success('Migration rejected');
      await refetch();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not reject migration'));
    } finally {
      setBusy(false);
    }
  };

  if (isLoading || !data) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (canRunSetupWizard && !data.enabled) {
    return (
      <CellOrgSetupWizard
        onPublished={async () => {
          await refetch();
          await onBranchesChanged?.();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {data.enabled && units.length > 0 && canDragDrop && (
        <CellOrgDragDropBoard
          tree={data}
          branches={branches}
          onStructureChanged={async () => {
            await refetch();
            await onBranchesChanged?.();
          }}
        />
      )}

      {data.enabled && units.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
            <div>
              <CardTitle className="text-base">Org units</CardTitle>
              <CardDescription>Edit leaders, assistants, and re-parent zones or districts.</CardDescription>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => setUnitsOpen((open) => !open)}>
              {unitsOpen ? 'Hide' : 'Open'}
            </Button>
          </CardHeader>
          {unitsOpen ? (
          <CardContent className="grid gap-4 lg:grid-cols-2">
            {units.map((u) => {
              const childLabel = canConfigure ? childLabelFor(u) : null;
              return (
                <div key={u.id}>
                  <OrgUnitEditor
                    unit={u}
                    units={units}
                    canConfigure={canConfigure}
                    canReparent={canReparent}
                    canAssignLeaders={canAssignLeaders}
                    onSaved={async () => {
                      await refetch();
                    }}
                  />
                  {childLabel ? (
                    <AddChildOrgUnit
                      parent={u}
                      childLabel={childLabel}
                      onCreated={async () => {
                        await refetch();
                      }}
                    />
                  ) : null}
                </div>
              );
            })}
          </CardContent>
          ) : null}
        </Card>
      )}

      {canConfigure && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
            <div>
              <CardTitle className="text-base">Create Your Cell System Organisational Structure</CardTitle>
              <CardDescription>
                Rename levels and disable optional tiers (province stays required). When off, cells
                use provinces only.
              </CardDescription>
            </div>
            <Button type="button" size="sm" onClick={() => setLadderOpen((open) => !open)}>
              {ladderOpen ? 'Hide' : 'Create New'}
            </Button>
          </CardHeader>
          {ladderOpen ? (
          <CardContent className="space-y-4">
            {ladder.map((level) => (
              <div key={level.key} className="flex flex-wrap items-end gap-3">
                <div className="min-w-[140px] space-y-1">
                  <Label>{level.label}</Label>
                  <Input
                    value={level.label}
                    onChange={(e) =>
                      setDraftLevels((prev) =>
                        prev.map((row) =>
                          row.key === level.key ? { ...row, label: e.target.value } : row,
                        ),
                      )
                    }
                  />
                </div>
                <label className="flex items-center gap-2 pb-2 text-sm">
                  <input
                    type="checkbox"
                    checked={level.enabled}
                    onChange={(e) =>
                      setDraftLevels((prev) =>
                        prev.map((row) =>
                          row.key === level.key ? { ...row, enabled: e.target.checked } : row,
                        ),
                      )
                    }
                  />
                  Enabled
                </label>
              </div>
            ))}
            <Button size="sm" disabled={busy} onClick={saveLadder}>
              Save ladder
            </Button>
          </CardContent>
          ) : null}
        </Card>
      )}

      {canConfigure && !data.enabled && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Enable org hierarchy</CardTitle>
            <CardDescription>
              Creates one default district and zone per province and assigns cells to the zone.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={busy} onClick={proposeMigration}>
              {data.pendingMigrationId ? 'Refresh proposal' : 'Create migration proposal'}
            </Button>
            {data.pendingMigrationId && (
              <>
                <Button size="sm" disabled={busy} onClick={approveMigration}>
                  Approve and enable
                </Button>
                <Button variant="destructive" size="sm" disabled={busy} onClick={rejectMigration}>
                  Reject
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      )}

    </div>
  );
}