'use client';

import { useEffect, useMemo, useState } from 'react';
import type {
  CellOrgSetupWizardContextDto,
  CellOrgSetupWizardDraft,
  CellOrgSetupWizardNode,
} from '@church-hub/shared-types';
import { DEFAULT_CELL_ORG_LADDER, orgLadderHasEnabledLevel } from '@church-hub/shared-types';
import { ChevronLeft, ChevronRight, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import {
  ORG_SETUP_WIZARD_STEPS,
  activeWizardStepIndices,
  childNodes,
  isLevelEnabled,
  newWizardClientKey,
  nodesOfLevel,
  orgWizardCanAddRootNode,
  orgWizardChildParents,
  zoneParentCandidates,
} from '@/lib/cell-org-setup-wizard.util';
import { BranchLeaderSelect } from '@/components/ministry-cells/BranchLeaderSelect';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

type Props = {
  onPublished: () => Promise<void>;
};

function levelLabel(draft: CellOrgSetupWizardDraft, key: 'province' | 'district' | 'zone') {
  return draft.ladder.levels.find((l) => l.key === key)?.label ?? key;
}

export function CellOrgSetupWizard({ onPublished }: Props) {
  const { data, isLoading, refetch } = useApiQuery<CellOrgSetupWizardContextDto>(
    ['ministry-cells', 'org-setup-wizard'],
    '/ministry-cells/org-hierarchy/setup-wizard',
  );

  const [stepIndex, setStepIndex] = useState(0);
  const [draft, setDraft] = useState<CellOrgSetupWizardDraft | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data?.draft) setDraft(data.draft);
    else if (data && !data.enabled) {
      setDraft({
        version: 2,
        ladder: data.ladder ?? DEFAULT_CELL_ORG_LADDER,
        nodes: [],
      });
    }
  }, [data]);

  const activeSteps = useMemo(
    () => (draft ? activeWizardStepIndices(draft) : [0]),
    [draft],
  );
  const currentStep = activeSteps[stepIndex] ?? 0;
  const stepMeta = ORG_SETUP_WIZARD_STEPS[currentStep];

  const saveDraft = async (next: CellOrgSetupWizardDraft) => {
    setDraft(next);
    setBusy(true);
    try {
      await api.put('/ministry-cells/org-hierarchy/setup-wizard', next);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not save progress'));
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const updateDraft = async (updater: (prev: CellOrgSetupWizardDraft) => CellOrgSetupWizardDraft) => {
    if (!draft) return;
    const next = updater(draft);
    await saveDraft(next);
  };

  const addProvince = async () => {
    if (!draft) return;
    const name = `Province ${nodesOfLevel(draft.nodes, 'province').length + 1}`;
    await updateDraft((prev) => ({
      ...prev,
      nodes: [
        ...prev.nodes,
        {
          clientKey: newWizardClientKey('province'),
          levelKey: 'province',
          name,
          parentClientKey: null,
          cellProvinceId: null,
          leaderUserId: null,
          assistantUserIds: [],
          branchIds: [],
        },
      ],
    }));
  };

  const importExistingProvinces = async () => {
    if (!draft || !data?.provinces.length) return;
    const existingKeys = new Set(
      draft.nodes
        .filter((n) => n.cellProvinceId)
        .map((n) => n.cellProvinceId as string),
    );
    const toAdd = data.provinces.filter((p) => !existingKeys.has(p.id));
    if (!toAdd.length) {
      toast.message('All provinces are already in the draft');
      return;
    }
    await updateDraft((prev) => ({
      ...prev,
      nodes: [
        ...prev.nodes,
        ...toAdd.map((p) => ({
          clientKey: `province-${p.id}`,
          levelKey: 'province' as const,
          name: p.name,
          parentClientKey: null,
          cellProvinceId: p.id,
          leaderUserId: p.leaderUserId,
          assistantUserIds: [],
          branchIds: [],
        })),
      ],
    }));
  };

  const addChild = async (
    level: 'district' | 'zone',
    parentClientKey: string | null,
    defaultName: string,
  ) => {
    if (!draft) return;
    await updateDraft((prev) => ({
      ...prev,
      nodes: [
        ...prev.nodes,
        {
          clientKey: newWizardClientKey(level),
          levelKey: level,
          name: defaultName,
          parentClientKey,
          referencePostcode: '',
          leaderUserId: null,
          assistantUserIds: [],
          branchIds: [],
        },
      ],
    }));
  };

  const removeNode = async (clientKey: string) => {
    if (!draft) return;
    const drop = new Set<string>();
    const walk = (key: string) => {
      drop.add(key);
      draft.nodes.filter((n) => n.parentClientKey === key).forEach((c) => walk(c.clientKey));
    };
    walk(clientKey);
    await updateDraft((prev) => ({
      ...prev,
      nodes: prev.nodes.filter((n) => !drop.has(n.clientKey)),
    }));
  };

  const patchNode = (clientKey: string, patch: Partial<CellOrgSetupWizardNode>) => {
    if (!draft) return;
    setDraft({
      ...draft,
      nodes: draft.nodes.map((n) => (n.clientKey === clientKey ? { ...n, ...patch } : n)),
    });
  };

  const commitNodeField = async () => {
    if (!draft) return;
    await saveDraft(draft);
  };

  const publish = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      await api.put('/ministry-cells/org-hierarchy/setup-wizard', draft);
      await api.post('/ministry-cells/org-hierarchy/setup-wizard/publish');
      toast.success('Org structure published');
      await refetch();
      await onPublished();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not publish org structure'));
    } finally {
      setBusy(false);
    }
  };

  const goNext = async () => {
    if (draft && stepMeta.id !== 'review') {
      try {
        await saveDraft(draft);
      } catch {
        return;
      }
    }
    if (stepIndex < activeSteps.length - 1) setStepIndex(stepIndex + 1);
  };

  const goBack = () => {
    if (stepIndex > 0) setStepIndex(stepIndex - 1);
  };

  if (isLoading || !data || data.enabled || !draft) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const assignedBranchIds = new Set(
    draft.nodes.flatMap((n) => (n.levelKey === 'zone' ? (n.branchIds ?? []) : [])),
  );
  const unmappedBranches =
    data.branches?.filter((b) => !assignedBranchIds.has(b.id)) ?? [];

  return (
    <Card data-testid="cell-org-setup-wizard">
      <CardHeader>
        <CardTitle className="text-base">Set up org structure</CardTitle>
        <CardDescription>
          Step {stepIndex + 1} of {activeSteps.length}: {stepMeta.label}. Progress is saved as you
          go; publish on the last step enables the org tree.
        </CardDescription>
        <div className="flex flex-wrap gap-2 pt-2">
          {activeSteps.map((idx, i) => (
            <button
              key={ORG_SETUP_WIZARD_STEPS[idx].id}
              type="button"
              className={cn(
                'rounded-full px-3 py-1 text-xs',
                i === stepIndex ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
              )}
              onClick={() => setStepIndex(i)}
            >
              {ORG_SETUP_WIZARD_STEPS[idx].label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {stepMeta.id === 'ladder' && (
          <div className="space-y-4">
            {draft.ladder.levels.map((level) => (
              <div key={level.key} className="flex flex-wrap items-end gap-3">
                <div className="min-w-[140px] space-y-1">
                  <Label>{level.label}</Label>
                  <Input
                    value={level.label}
                    disabled={busy}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        ladder: {
                          levels: draft.ladder.levels.map((row) =>
                            row.key === level.key ? { ...row, label: e.target.value } : row,
                          ),
                        },
                      })
                    }
                    onBlur={commitNodeField}
                  />
                </div>
                <label className="flex items-center gap-2 pb-2 text-sm">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={level.enabled}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      setDraft({
                        ...draft,
                        ladder: {
                          levels: draft.ladder.levels.map((row) =>
                            row.key === level.key ? { ...row, enabled } : row,
                          ),
                        },
                      });
                    }}
                    onBlur={commitNodeField}
                  />
                  Enabled
                </label>
              </div>
            ))}
            <p className="text-sm text-muted-foreground">
              Leave all levels off to keep the legacy cell layout. Enable only the levels your
              church uses before publishing the org tree.
            </p>
          </div>
        )}

        {stepMeta.id === 'provinces' && isLevelEnabled(draft, 'province') && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={addProvince}>
                <Plus className="mr-1 h-4 w-4" />
                Add {levelLabel(draft, 'province')}
              </Button>
              {data.provinces.length > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={importExistingProvinces}
                >
                  Import existing provinces
                </Button>
              ) : null}
            </div>
            {nodesOfLevel(draft.nodes, 'province').map((node) => (
              <ProvinceRow
                key={node.clientKey}
                node={node}
                busy={busy}
                onName={(name) => patchNode(node.clientKey, { name })}
                onBlur={commitNodeField}
                onRemove={() => removeNode(node.clientKey)}
              />
            ))}
          </div>
        )}

        {stepMeta.id === 'districts' && isLevelEnabled(draft, 'district') && (
          <>
            {orgWizardCanAddRootNode(draft, 'district') ? (
              <RootOrgLevelBlock
                draft={draft}
                level="district"
                busy={busy}
                onAdd={(name) => addChild('district', null, name)}
                onPatch={patchNode}
                onBlur={commitNodeField}
                onRemove={removeNode}
                label={levelLabel(draft, 'district')}
              />
            ) : null}
            <LevelStep
              draft={draft}
              level="district"
              parentLevel="province"
              parents={orgWizardChildParents(draft, 'district')}
              busy={busy}
              onAdd={addChild}
              onPatch={patchNode}
              onBlur={commitNodeField}
              onRemove={removeNode}
            />
          </>
        )}

        {stepMeta.id === 'zones' && isLevelEnabled(draft, 'zone') && (
          <>
            {orgWizardCanAddRootNode(draft, 'zone') ? (
              <RootOrgLevelBlock
                draft={draft}
                level="zone"
                busy={busy}
                onAdd={(name) => addChild('zone', null, name)}
                onPatch={patchNode}
                onBlur={commitNodeField}
                onRemove={removeNode}
                label={levelLabel(draft, 'zone')}
                showPostcode
              />
            ) : null}
            <LevelStep
              draft={draft}
              level="zone"
              parentLevel={isLevelEnabled(draft, 'district') ? 'district' : 'province'}
              parents={orgWizardChildParents(draft, 'zone')}
              busy={busy}
              onAdd={(level, parentKey, name) => addChild(level, parentKey, name)}
              onPatch={patchNode}
              onBlur={commitNodeField}
              onRemove={removeNode}
              showPostcode
            />
          </>
        )}

        {stepMeta.id === 'leaders' && (
          <div className="space-y-4">
            {draft.nodes.map((node) => (
              <div key={node.clientKey} className="rounded-md border border-border p-3 space-y-2">
                <p className="text-sm font-medium capitalize">
                  {node.levelKey} — {node.name}
                </p>
                {node.levelKey === 'province' ? (
                  <ProvincialLeaderPick
                    value={node.leaderUserId ?? ''}
                    disabled={busy}
                    onChange={(leaderUserId) => {
                      patchNode(node.clientKey, { leaderUserId: leaderUserId || null });
                    }}
                    onBlur={commitNodeField}
                  />
                ) : (
                  <BranchLeaderSelect
                    label={`${node.levelKey} leader`}
                    value={node.leaderUserId ?? ''}
                    disabled={busy}
                    onChange={(leaderUserId) => {
                      patchNode(node.clientKey, { leaderUserId: leaderUserId || null });
                    }}
                  />
                )}
              </div>
            ))}
          </div>
        )}

        {stepMeta.id === 'cells' && isLevelEnabled(draft, 'zone') && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Assign cells to zones now or leave them unmapped — you can map them later on the
              structure board.
            </p>
            {nodesOfLevel(draft.nodes, 'zone').map((zone) => (
              <div key={zone.clientKey} className="space-y-2 rounded-md border border-border p-3">
                <p className="font-medium">{zone.name}</p>
                <Select
                  value=""
                  onValueChange={async (branchId) => {
                    const ids = new Set(zone.branchIds ?? []);
                    ids.add(branchId);
                    patchNode(zone.clientKey, { branchIds: [...ids] });
                    await saveDraft({
                      ...draft,
                      nodes: draft.nodes.map((n) =>
                        n.clientKey === zone.clientKey
                          ? { ...n, branchIds: [...ids] }
                          : n,
                      ),
                    });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Add cell to this zone" />
                  </SelectTrigger>
                  <SelectContent>
                    {unmappedBranches
                      .filter((b) => !assignedBranchIds.has(b.id) || zone.branchIds?.includes(b.id))
                      .filter((b) => !(zone.branchIds ?? []).includes(b.id))
                      .map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.name}
                          {b.postcode ? ` (${b.postcode})` : ''}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                <ul className="flex flex-wrap gap-2">
                  {(zone.branchIds ?? []).map((bid) => {
                    const b = data.branches.find((x) => x.id === bid);
                    return (
                      <li
                        key={bid}
                        className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs"
                      >
                        {b?.name ?? bid.slice(0, 8)}
                        <button
                          type="button"
                          className="text-muted-foreground hover:text-foreground"
                          onClick={async () => {
                            const nextIds = (zone.branchIds ?? []).filter((id) => id !== bid);
                            await updateDraft((prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) =>
                                n.clientKey === zone.clientKey
                                  ? { ...n, branchIds: nextIds }
                                  : n,
                              ),
                            }));
                          }}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}

        {stepMeta.id === 'review' && (
          <div className="space-y-3 text-sm">
            <p>
              <strong>Ladder:</strong>{' '}
              {orgLadderHasEnabledLevel(draft.ladder)
                ? `${draft.ladder.levels
                    .filter((l) => l.enabled)
                    .map((l) => l.label)
                    .join(' → ')} → Cells`
                : 'Legacy cells only (no org levels enabled)'}
            </p>
            <p>
              <strong>Org units:</strong> {draft.nodes.length} ({nodesOfLevel(draft.nodes, 'province').length}{' '}
              provinces, {nodesOfLevel(draft.nodes, 'district').length} districts,{' '}
              {nodesOfLevel(draft.nodes, 'zone').length} zones)
            </p>
            <p>
              <strong>Cells mapped:</strong> {assignedBranchIds.size} of {data.branches.length}
            </p>
            {unmappedBranches.length > 0 && (
              <p className="text-muted-foreground">
                Unmapped cells ({unmappedBranches.length}) will stay on provinces only until you
                assign zones.
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" disabled={stepIndex === 0 || busy} onClick={goBack}>
            <ChevronLeft className="mr-1 h-4 w-4" />
            Back
          </Button>
          {stepMeta.id === 'review' ? (
            <Button
              type="button"
              disabled={busy || !orgLadderHasEnabledLevel(draft.ladder)}
              title={
                orgLadderHasEnabledLevel(draft.ladder)
                  ? undefined
                  : 'Enable at least one org level to publish'
              }
              onClick={publish}
            >
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Publish org structure
            </Button>
          ) : (
            <Button type="button" disabled={busy} onClick={goNext}>
              Next
              <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function ProvinceRow({
  node,
  busy,
  onName,
  onBlur,
  onRemove,
}: {
  node: CellOrgSetupWizardNode;
  busy: boolean;
  onName: (name: string) => void;
  onBlur: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-md border border-border p-3">
      <div className="min-w-[200px] flex-1 space-y-1">
        <Label>Name</Label>
        <Input
          value={node.name}
          disabled={busy}
          onChange={(e) => onName(e.target.value)}
          onBlur={onBlur}
        />
      </div>
      {node.cellProvinceId ? (
        <span className="pb-2 text-xs text-muted-foreground">Linked to existing province</span>
      ) : (
        <span className="pb-2 text-xs text-amber-700 dark:text-amber-400">New — assign leader before publish</span>
      )}
      <Button type="button" size="icon" variant="ghost" disabled={busy} onClick={onRemove}>
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

function RootOrgLevelBlock({
  draft,
  level,
  label,
  busy,
  onAdd,
  onPatch,
  onBlur,
  onRemove,
  showPostcode,
}: {
  draft: CellOrgSetupWizardDraft;
  level: 'district' | 'zone';
  label: string;
  busy: boolean;
  onAdd: (defaultName: string) => void;
  onPatch: (clientKey: string, patch: Partial<CellOrgSetupWizardNode>) => void;
  onBlur: () => void;
  onRemove: (clientKey: string) => void;
  showPostcode?: boolean;
}) {
  const rootNodes = nodesOfLevel(draft.nodes, level).filter((n) => !n.parentClientKey);
  return (
    <div className="mb-4 space-y-2 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">Top-level {label}</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() =>
            onAdd(`${label} ${rootNodes.length + 1}`)
          }
        >
          <Plus className="mr-1 h-4 w-4" />
          Add {label}
        </Button>
      </div>
      {rootNodes.map((node) => (
        <div key={node.clientKey} className="flex flex-wrap items-end gap-2 pl-2">
          <div className="min-w-[160px] flex-1 space-y-1">
            <Label>Name</Label>
            <Input
              value={node.name}
              disabled={busy}
              onChange={(e) => onPatch(node.clientKey, { name: e.target.value })}
              onBlur={onBlur}
            />
          </div>
          {showPostcode ? (
            <div className="min-w-[120px] space-y-1">
              <Label>Reference postcode</Label>
              <Input
                value={node.referencePostcode ?? ''}
                disabled={busy}
                placeholder="Optional"
                onChange={(e) => onPatch(node.clientKey, { referencePostcode: e.target.value })}
                onBlur={onBlur}
              />
            </div>
          ) : null}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            disabled={busy}
            onClick={() => onRemove(node.clientKey)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
    </div>
  );
}

function LevelStep({
  draft,
  level,
  parentLevel,
  parents,
  busy,
  onAdd,
  onPatch,
  onBlur,
  onRemove,
  showPostcode,
}: {
  draft: CellOrgSetupWizardDraft;
  level: 'district' | 'zone';
  parentLevel: 'province' | 'district';
  parents: CellOrgSetupWizardNode[];
  busy: boolean;
  onAdd: (level: 'district' | 'zone', parentClientKey: string, defaultName: string) => void;
  onPatch: (clientKey: string, patch: Partial<CellOrgSetupWizardNode>) => void;
  onBlur: () => void;
  onRemove: (clientKey: string) => void;
  showPostcode?: boolean;
}) {
  if (!parents.length) return null;

  return (
    <div className="space-y-4">
      {parents.map((parent) => (
        <div key={parent.clientKey} className="space-y-2 rounded-md border border-dashed border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">
              Under {parent.levelKey} “{parent.name}”
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                onAdd(
                  level,
                  parent.clientKey,
                  `${parent.name} ${level === 'district' ? 'District' : 'Zone'}`,
                )
              }
            >
              <Plus className="mr-1 h-4 w-4" />
              Add {level}
            </Button>
          </div>
          {childNodes(draft.nodes, parent.clientKey)
            .filter((n) => n.levelKey === level)
            .map((node) => (
              <div key={node.clientKey} className="flex flex-wrap items-end gap-2 pl-2">
                <div className="min-w-[160px] flex-1 space-y-1">
                  <Label>Name</Label>
                  <Input
                    value={node.name}
                    disabled={busy}
                    onChange={(e) => onPatch(node.clientKey, { name: e.target.value })}
                    onBlur={onBlur}
                  />
                </div>
                {showPostcode ? (
                  <div className="min-w-[120px] space-y-1">
                    <Label>Reference postcode</Label>
                    <Input
                      value={node.referencePostcode ?? ''}
                      disabled={busy}
                      placeholder="Optional"
                      onChange={(e) =>
                        onPatch(node.clientKey, { referencePostcode: e.target.value })
                      }
                      onBlur={onBlur}
                    />
                  </div>
                ) : null}
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => onRemove(node.clientKey)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
        </div>
      ))}
      {!parents.length && (
        <p className="text-sm text-muted-foreground">
          Add {parentLevel} units in the previous steps first.
        </p>
      )}
    </div>
  );
}

function ProvincialLeaderPick({
  value,
  onChange,
  onBlur,
  disabled,
}: {
  value: string;
  onChange: (id: string) => void;
  onBlur: () => void;
  disabled?: boolean;
}) {
  const { data: candidates = [] } = useApiQuery<{ id: string; name: string; email: string }[]>(
    ['ministry-cells', 'provincial-leader-candidates'],
    '/ministry-cells/provincial-leader-candidates',
  );
  return (
    <div className="space-y-1">
      <Label>Provincial leader</Label>
      <select
        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      >
        <option value="">Select leader…</option>
        {candidates.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} ({c.email})
          </option>
        ))}
      </select>
    </div>
  );
}