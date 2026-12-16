'use client';

import { useEffect, useMemo, useState } from 'react';
import type { CellOrgLevelKey, CellOrgTreeDto, CellOrgUnitDto } from '@church-hub/shared-types';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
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

type Props = {
  canConfigure: boolean;
  canReparent?: boolean;
};

function OrgUnitEditor({
  unit,
  units,
  canConfigure,
  canReparent,
  onSaved,
}: {
  unit: CellOrgUnitDto;
  units: CellOrgUnitDto[];
  canConfigure: boolean;
  canReparent: boolean;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(unit.name);
  const [leaderId, setLeaderId] = useState(unit.leaderUserId ?? '');
  const [assistantId, setAssistantId] = useState(unit.assistantUserIds[0] ?? '');
  const [parentId, setParentId] = useState(unit.parentId ?? '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(unit.name);
    setLeaderId(unit.leaderUserId ?? '');
    setAssistantId(unit.assistantUserIds[0] ?? '');
    setParentId(unit.parentId ?? '');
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

  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{unit.levelKey}</span>
        {unit.branchIds.length > 0 && (
          <span className="text-xs text-muted-foreground">{unit.branchIds.length} cell(s)</span>
        )}
      </div>
      <div className="space-y-1">
        <Label>Name</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} disabled={busy} />
      </div>
      <BranchLeaderSelect
        label="Leader"
        value={leaderId}
        onChange={setLeaderId}
        disabled={busy}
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
      <Button type="button" size="sm" disabled={busy} onClick={save}>
        Save unit
      </Button>
    </div>
  );
}

export function CellOrgHierarchyPanel({ canConfigure, canReparent = canConfigure }: Props) {
  const { data, isLoading, refetch } = useApiQuery<CellOrgTreeDto>(
    ['ministry-cells', 'org-hierarchy'],
    '/ministry-cells/org-hierarchy',
  );
  const [busy, setBusy] = useState(false);
  const [draftLevels, setDraftLevels] = useState<
    Array<{ key: CellOrgLevelKey; label: string; enabled: boolean }>
  >([]);

  useEffect(() => {
    if (data?.ladder.levels) setDraftLevels(data.ladder.levels);
  }, [data?.ladder.levels]);

  const ladder = draftLevels.length ? draftLevels : (data?.ladder.levels ?? []);
  const units = data?.units ?? [];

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

  return (
    <div className="space-y-6">
      {canConfigure && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Org ladder</CardTitle>
            <CardDescription>
              Rename levels and disable optional tiers (province stays required). When off, cells
              use provinces only.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {ladder.map((level) => (
              <div key={level.key} className="flex flex-wrap items-end gap-3">
                <div className="min-w-[140px] space-y-1">
                  <Label>{level.key}</Label>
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
                    disabled={level.key === 'province'}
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

      {data.enabled && units.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Org units</CardTitle>
            <CardDescription>Edit leaders, assistants, and re-parent zones or districts.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 lg:grid-cols-2">
            {units.map((u) => (
              <OrgUnitEditor
                key={u.id}
                unit={u}
                units={units}
                canConfigure={canConfigure}
                canReparent={canReparent}
                onSaved={async () => {
                  await refetch();
                }}
              />
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}