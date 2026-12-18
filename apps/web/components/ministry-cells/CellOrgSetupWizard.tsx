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
import { CellPersonPicker } from '@/components/ministry-cells/CellPersonPicker';
import { CellOrgWizardReviewTree } from '@/components/ministry-cells/CellOrgWizardReviewTree';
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
import { getWizardDraftStructureIssues } from '@/lib/cell-org-wizard-tree.util';
import { cn } from '@/lib/utils';

type Props = {
  onPublished: () => Promise<void>;
};

function levelLabel(draft: CellOrgSetupWizardDraft, key: 'province' | 'district' | 'zone') {
  return draft.ladder.levels.find((l) => l.key === key)?.label ?? key;
}

function ReviewSummaryStrip({
  draft,
  branchesCount,
  assigned,
}: {
  draft: CellOrgSetupWizardDraft;
  branchesCount: number;
  assigned: number;
}) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
      <span>
        <strong className="text-foreground">Ladder:</strong>{' '}
        {orgLadderHasEnabledLevel(draft.ladder)
          ? `${draft.ladder.levels
              .filter((l) => l.enabled)
              .map((l) => l.label)
              .join(' → ')} → Cells`
          : 'Legacy cells only'}
      </span>
      <span>
        <strong className="text-foreground">Org units:</strong> {draft.nodes.length}
      </span>
      <span>
        <strong className="text-foreground">Cells mapped:</strong> {assigned} of {branchesCount}
      </span>
    </div>
  );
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
    const rollback = draft;
    setDraft(next);
    setBusy(true);
    try {
      await api.put('/ministry-cells/org-hierarchy/setup-wizard', next);
    } catch (err) {
      if (rollback) setDraft(rollback);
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
      const msg = apiErrorMessage(err, 'Could not publish org structure');
      toast.error(
        msg === 'Internal server error'
          ? 'Publish failed on the server. Redeploy the latest API (org wizard publish fix) and try again.'
          : msg,
      );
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

  const structureIssues = useMemo(
    () => (draft ? getWizardDraftStructureIssues(draft) : []),
    [draft],
  );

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
  const zonesEnabled = isLevelEnabled(draft, 'zone');
  const publishBlocked = !orgLadderHasEnabledLevel(draft.ladder) || structureIssues.length > 0;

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
          <LeadersStep
            draft={draft}
            busy={busy}
            onAssignLeader={async (clientKey, leaderUserId) => {
              await updateDraft((prev) => ({
                ...prev,
                nodes: prev.nodes.map((n) =>
                  n.clientKey === clientKey
                    ? { ...n, leaderUserId: leaderUserId || null }
                    : n,
                ),
              }));
            }}
          />
        )}

        {stepMeta.id === 'cells' && isLevelEnabled(draft, 'zone') && (
          <MapCellsStep
            draft={draft}
            branches={data.branches}
            unmappedBranches={unmappedBranches}
            assignedBranchIds={assignedBranchIds}
            onAssignBranch={async (zoneClientKey, branchId) => {
              await updateDraft((prev) => ({
                ...prev,
                nodes: prev.nodes.map((n) => {
                  if (n.clientKey !== zoneClientKey) return n;
                  const ids = new Set(n.branchIds ?? []);
                  ids.add(branchId);
                  return { ...n, branchIds: [...ids] };
                }),
              }));
            }}
            onRemoveBranch={async (zoneClientKey, branchId) => {
              await updateDraft((prev) => ({
                ...prev,
                nodes: prev.nodes.map((n) =>
                  n.clientKey === zoneClientKey
                    ? { ...n, branchIds: (n.branchIds ?? []).filter((id) => id !== branchId) }
                    : n,
                ),
              }));
            }}
          />
        )}

        {stepMeta.id === 'review' && (
          <div className="space-y-4">
            <ReviewSummaryStrip
              draft={draft}
              branchesCount={data.branches.length}
              assigned={assignedBranchIds.size}
            />
            {structureIssues.length > 0 ? (
              <div
                className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                role="alert"
                data-testid="wizard-structure-issues"
              >
                <p className="font-medium">Fix before publishing</p>
                <ul className="mt-1 list-inside list-disc space-y-0.5">
                  {structureIssues.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {zonesEnabled && unmappedBranches.length > 0 ? (
              <p className="text-sm text-amber-800 dark:text-amber-200">
                {unmappedBranches.length} cell{unmappedBranches.length === 1 ? '' : 's'} not mapped
                to a zone — you can publish anyway; unmapped cells stay on the legacy layout until
                assigned.
              </p>
            ) : null}
            {orgLadderHasEnabledLevel(draft.ladder) ? (
              <CellOrgWizardReviewTree
                draft={draft}
                branches={data.branches}
                levelLabels={{
                  province: levelLabel(draft, 'province'),
                  district: levelLabel(draft, 'district'),
                  zone: levelLabel(draft, 'zone'),
                }}
                busy={busy}
                onSaveNodes={async (nodes) => {
                  await updateDraft((prev) => ({ ...prev, nodes }));
                }}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                Enable at least one org level on the ladder step to preview a hierarchy tree before
                publishing.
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
              disabled={busy || publishBlocked}
              title={
                publishBlocked && structureIssues[0]
                  ? structureIssues[0]
                  : publishBlocked
                    ? 'Enable at least one org level to publish'
                    : undefined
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

type WizardBranch = { id: string; name: string; postcode: string | null };

function ZoneCellAssignment({
  zone,
  branches,
  unmappedBranches,
  assignedBranchIds,
  onAssignBranch,
  onRemoveBranch,
}: {
  zone: CellOrgSetupWizardNode;
  branches: WizardBranch[];
  unmappedBranches: WizardBranch[];
  assignedBranchIds: Set<string>;
  onAssignBranch: (branchId: string) => Promise<void>;
  onRemoveBranch: (branchId: string) => Promise<void>;
}) {
  const candidates = unmappedBranches.filter(
    (b) => !(zone.branchIds ?? []).includes(b.id),
  );

  return (
    <div className="flex h-full flex-col gap-2 rounded-md border border-border/60 bg-background p-2.5 sm:p-3">
      <p className="truncate text-xs font-semibold leading-tight text-foreground">{zone.name}</p>
      <Select
        value=""
        onValueChange={(branchId) => {
          if (!branchId) return;
          void onAssignBranch(branchId);
        }}
      >
        <SelectTrigger className="h-9 text-xs">
          <SelectValue placeholder="Add cell to this zone" />
        </SelectTrigger>
        <SelectContent>
          {candidates.length === 0 ? (
            <SelectItem value="__none" disabled>
              {assignedBranchIds.size >= branches.length
                ? 'All cells assigned'
                : 'No cells available'}
            </SelectItem>
          ) : (
            candidates.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.name}
                {b.postcode ? ` (${b.postcode})` : ''}
              </SelectItem>
            ))
          )}
        </SelectContent>
      </Select>
      {(zone.branchIds ?? []).length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {(zone.branchIds ?? []).map((bid) => {
            const b = branches.find((x) => x.id === bid);
            return (
              <li
                key={bid}
                className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[11px]"
              >
                <span className="truncate">{b?.name ?? bid.slice(0, 8)}</span>
                <button
                  type="button"
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                  aria-label={`Remove ${b?.name ?? 'cell'}`}
                  onClick={() => void onRemoveBranch(bid)}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function MapCellsStep({
  draft,
  branches,
  unmappedBranches,
  assignedBranchIds,
  onAssignBranch,
  onRemoveBranch,
}: {
  draft: CellOrgSetupWizardDraft;
  branches: WizardBranch[];
  unmappedBranches: WizardBranch[];
  assignedBranchIds: Set<string>;
  onAssignBranch: (zoneClientKey: string, branchId: string) => Promise<void>;
  onRemoveBranch: (zoneClientKey: string, branchId: string) => Promise<void>;
}) {
  const provinceLabel = levelLabel(draft, 'province');
  const districtLabel = levelLabel(draft, 'district');
  const zoneLabel = levelLabel(draft, 'zone');
  const provinces = nodesOfLevel(draft.nodes, 'province');
  const rootDistricts = nodesOfLevel(draft.nodes, 'district').filter((n) => !n.parentClientKey);
  const rootZones = nodesOfLevel(draft.nodes, 'zone').filter((n) => !n.parentClientKey);

  const zonePickerProps = (zone: CellOrgSetupWizardNode) => ({
    zone,
    branches,
    unmappedBranches,
    assignedBranchIds,
    onAssignBranch: (branchId: string) => onAssignBranch(zone.clientKey, branchId),
    onRemoveBranch: (branchId: string) => onRemoveBranch(zone.clientKey, branchId),
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Assign cells to zones now or leave them unmapped — you can map them later on the structure
        board.
      </p>

      {provinces.length > 0 ? (
        <div className="space-y-4">
          {provinces.map((province) => {
            const districts = childNodes(draft.nodes, province.clientKey).filter(
              (n) => n.levelKey === 'district',
            );
            const directZones = childNodes(draft.nodes, province.clientKey).filter(
              (n) => n.levelKey === 'zone',
            );
            return (
              <section
                key={province.clientKey}
                className="overflow-hidden rounded-lg border border-border bg-card shadow-sm"
              >
                <header className="border-b border-border/80 bg-muted/35 px-4 py-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {provinceLabel}
                  </p>
                  <p className="font-heading text-base font-semibold text-foreground">
                    {province.name}
                  </p>
                </header>
                <div className="space-y-3 p-3 sm:p-4">
                  {districts.length > 0 ? (
                    <div className="space-y-2 border-l-2 border-primary/25 pl-3 sm:pl-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {districtLabel}
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {districts.map((district) => {
                          const zones = childNodes(draft.nodes, district.clientKey).filter(
                            (n) => n.levelKey === 'zone',
                          );
                          return (
                            <div
                              key={district.clientKey}
                              className="flex h-full flex-col gap-2 rounded-md border border-dashed border-border/80 bg-muted/15 p-2.5 sm:p-3"
                            >
                              <p className="text-sm font-semibold leading-tight text-foreground">
                                {district.name}
                              </p>
                              {zones.length > 0 ? (
                                <div className="space-y-1.5">
                                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                    {zoneLabel}
                                  </p>
                                  <div className="grid gap-2 sm:grid-cols-2">
                                    {zones.map((zone) => (
                                      <ZoneCellAssignment key={zone.clientKey} {...zonePickerProps(zone)} />
                                    ))}
                                  </div>
                                </div>
                              ) : (
                                <p className="text-xs text-muted-foreground">No zones in this district.</p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                  {directZones.length > 0 ? (
                    <div className="space-y-2 border-l-2 border-primary/25 pl-3 sm:pl-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {zoneLabel}
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {directZones.map((zone) => (
                          <ZoneCellAssignment key={zone.clientKey} {...zonePickerProps(zone)} />
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </section>
            );
          })}
        </div>
      ) : null}

      {rootDistricts.length > 0 ? (
        <OrgLeaderGroupSection
          title={`Top-level ${districtLabel}`}
          description={`Map cells to zones under each ${districtLabel.toLowerCase()}.`}
        >
          {rootDistricts.map((district) => {
            const zones = childNodes(draft.nodes, district.clientKey).filter(
              (n) => n.levelKey === 'zone',
            );
            return (
              <div
                key={district.clientKey}
                className="flex h-full flex-col gap-2 rounded-lg border border-border bg-muted/10 p-2.5 sm:p-3"
              >
                <p className="text-sm font-semibold leading-tight">{district.name}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {zones.map((zone) => (
                    <ZoneCellAssignment key={zone.clientKey} {...zonePickerProps(zone)} />
                  ))}
                </div>
              </div>
            );
          })}
        </OrgLeaderGroupSection>
      ) : null}

      {rootZones.length > 0 ? (
        <OrgLeaderGroupSection
          title={`Top-level ${zoneLabel}`}
          description="Assign cells directly to zones."
        >
          {rootZones.map((zone) => (
            <ZoneCellAssignment key={zone.clientKey} {...zonePickerProps(zone)} />
          ))}
        </OrgLeaderGroupSection>
      ) : null}
    </div>
  );
}

function LeadersStep({
  draft,
  busy,
  onAssignLeader,
}: {
  draft: CellOrgSetupWizardDraft;
  busy: boolean;
  onAssignLeader: (clientKey: string, leaderUserId: string) => Promise<void>;
}) {
  const provinceLabel = levelLabel(draft, 'province');
  const districtLabel = levelLabel(draft, 'district');
  const zoneLabel = levelLabel(draft, 'zone');

  const provinces = nodesOfLevel(draft.nodes, 'province');
  const rootDistricts = nodesOfLevel(draft.nodes, 'district').filter((n) => !n.parentClientKey);
  const rootZones = nodesOfLevel(draft.nodes, 'zone').filter((n) => !n.parentClientKey);

  const setLeader = (clientKey: string, leaderUserId: string) => {
    void onAssignLeader(clientKey, leaderUserId);
  };

  if (!draft.nodes.length) {
    return (
      <p className="text-sm text-muted-foreground">
        Add org units in the earlier steps, then return here to assign leaders.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Assign one primary leader per unit. Choose From Church Directory to search membership, or
        Add New to look up, create, or invite someone—the same flow as elsewhere in Ministry/Cells.
      </p>

      {provinces.length > 0 ? (
        <div className="space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {provinceLabel}
          </h3>
          {provinces.map((province) => {
            const districts = childNodes(draft.nodes, province.clientKey).filter(
              (n) => n.levelKey === 'district',
            );
            return (
              <section
                key={province.clientKey}
                className="overflow-hidden rounded-lg border border-border bg-card shadow-sm"
              >
                <header className="border-b border-border/80 bg-muted/35 px-4 py-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {provinceLabel}
                  </p>
                  <p className="font-heading text-base font-semibold text-foreground">{province.name}</p>
                </header>
                <div className="space-y-3 p-3 sm:p-4">
                  <LeaderUnitField
                    levelLabel={provinceLabel}
                    unitName={province.name}
                    variant="province"
                    leaderUserId={province.leaderUserId ?? ''}
                    provinceId={province.cellProvinceId ?? undefined}
                    busy={busy}
                    compact
                    onLeaderChange={(id) => setLeader(province.clientKey, id)}
                  />
                  {districts.length > 0 ? (
                    <div className="space-y-2 border-l-2 border-primary/25 pl-3 sm:pl-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {districtLabel}
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {districts.map((district) => {
                          const zones = childNodes(draft.nodes, district.clientKey).filter(
                            (n) => n.levelKey === 'zone',
                          );
                          return (
                            <div
                              key={district.clientKey}
                              className="flex h-full flex-col gap-2 rounded-md border border-dashed border-border/80 bg-muted/15 p-2.5 sm:p-3"
                            >
                              <p className="text-sm font-semibold leading-tight text-foreground">
                                {district.name}
                              </p>
                              <LeaderUnitField
                                levelLabel={districtLabel}
                                unitName={district.name}
                                leaderUserId={district.leaderUserId ?? ''}
                                busy={busy}
                                compact
                                onLeaderChange={(id) => setLeader(district.clientKey, id)}
                              />
                              {zones.length > 0 ? (
                                <div className="mt-1 space-y-1.5 border-t border-border/60 pt-2">
                                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                    {zoneLabel}
                                  </p>
                                  <div className="grid gap-2 sm:grid-cols-2">
                                    {zones.map((zone) => (
                                      <div
                                        key={zone.clientKey}
                                        className="rounded-md border border-border/60 bg-background px-2 py-1.5 sm:px-2.5"
                                      >
                                        <p className="mb-1.5 truncate text-xs font-medium text-foreground">
                                          {zone.name}
                                        </p>
                                        <LeaderUnitField
                                          levelLabel={zoneLabel}
                                          unitName={zone.name}
                                          leaderUserId={zone.leaderUserId ?? ''}
                                          busy={busy}
                                          compact
                                          onLeaderChange={(id) => setLeader(zone.clientKey, id)}
                                        />
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                  {isLevelEnabled(draft, 'zone') && districts.length === 0 ? (
                    <div className="space-y-2 border-l-2 border-primary/25 pl-3 sm:pl-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {zoneLabel}
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {childNodes(draft.nodes, province.clientKey)
                          .filter((n) => n.levelKey === 'zone')
                          .map((zone) => (
                            <div
                              key={zone.clientKey}
                              className="rounded-md border border-dashed border-border/80 bg-muted/15 p-2.5 sm:p-3"
                            >
                              <p className="mb-2 text-sm font-semibold leading-tight">{zone.name}</p>
                              <LeaderUnitField
                                levelLabel={zoneLabel}
                                unitName={zone.name}
                                leaderUserId={zone.leaderUserId ?? ''}
                                busy={busy}
                                compact
                                onLeaderChange={(id) => setLeader(zone.clientKey, id)}
                              />
                            </div>
                          ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </section>
            );
          })}
        </div>
      ) : null}

      {rootDistricts.length > 0 ? (
        <OrgLeaderGroupSection
          title={`Top-level ${districtLabel}`}
          description={`${districtLabel} units not under a ${provinceLabel.toLowerCase()}.`}
        >
          {rootDistricts.map((district) => (
            <OrgLeaderNestedUnit
              key={district.clientKey}
              draft={draft}
              node={district}
              districtLabel={districtLabel}
              zoneLabel={zoneLabel}
              busy={busy}
              setLeader={setLeader}
            />
          ))}
        </OrgLeaderGroupSection>
      ) : null}

      {rootZones.length > 0 ? (
        <OrgLeaderGroupSection
          title={`Top-level ${zoneLabel}`}
          description={`${zoneLabel} units with no parent district or ${provinceLabel.toLowerCase()}.`}
        >
          {rootZones.map((zone) => (
            <div key={zone.clientKey} className="rounded-md border border-border bg-background p-3">
              <p className="mb-2 text-sm font-semibold">{zone.name}</p>
              <LeaderUnitField
                levelLabel={zoneLabel}
                unitName={zone.name}
                leaderUserId={zone.leaderUserId ?? ''}
                busy={busy}
                onLeaderChange={(id) => setLeader(zone.clientKey, id)}
              />
            </div>
          ))}
        </OrgLeaderGroupSection>
      ) : null}
    </div>
  );
}

function OrgLeaderGroupSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
        {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function OrgLeaderNestedUnit({
  draft,
  node,
  districtLabel,
  zoneLabel,
  busy,
  setLeader,
}: {
  draft: CellOrgSetupWizardDraft;
  node: CellOrgSetupWizardNode;
  districtLabel: string;
  zoneLabel: string;
  busy: boolean;
  setLeader: (clientKey: string, leaderUserId: string) => void;
}) {
  const zones = childNodes(draft.nodes, node.clientKey).filter((n) => n.levelKey === 'zone');
  return (
    <div className="flex h-full flex-col gap-2 rounded-lg border border-border bg-muted/10 p-2.5 sm:p-3">
      <p className="text-sm font-semibold leading-tight">{node.name}</p>
      <LeaderUnitField
        levelLabel={districtLabel}
        unitName={node.name}
        leaderUserId={node.leaderUserId ?? ''}
        busy={busy}
        compact
        onLeaderChange={(id) => setLeader(node.clientKey, id)}
      />
      {zones.length > 0 ? (
        <div className="mt-1 space-y-1.5 border-t border-border/60 pt-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {zoneLabel}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {zones.map((zone) => (
              <div
                key={zone.clientKey}
                className="rounded-md border border-border/60 bg-background px-2 py-1.5 sm:px-2.5"
              >
                <p className="mb-1.5 truncate text-xs font-medium">{zone.name}</p>
                <LeaderUnitField
                  levelLabel={zoneLabel}
                  unitName={zone.name}
                  leaderUserId={zone.leaderUserId ?? ''}
                  busy={busy}
                  compact
                  onLeaderChange={(id) => setLeader(zone.clientKey, id)}
                />
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function LeaderUnitField({
  levelLabel,
  unitName,
  leaderUserId,
  busy,
  variant = 'branch',
  compact,
  provinceId,
  onLeaderChange,
}: {
  levelLabel: string;
  unitName: string;
  leaderUserId: string;
  busy: boolean;
  variant?: 'province' | 'branch';
  compact?: boolean;
  provinceId?: string;
  onLeaderChange: (leaderUserId: string) => void;
}) {
  const fieldId = `leader-${unitName.replace(/\s+/g, '-').slice(0, 24)}`;

  return (
    <div className={cn(compact && 'min-w-0')}>
      <CellPersonPicker
        idPrefix={fieldId}
        label={variant === 'province' ? 'Provincial leader' : `${levelLabel} leader`}
        value={leaderUserId}
        disabled={busy}
        fullWidth
        onChange={onLeaderChange}
        addNew={variant === 'province' ? 'provincial-minister' : 'cell-leader'}
        source={
          variant === 'province'
            ? { type: 'provincial', excludeProvinceId: provinceId }
            : { type: 'cell-minister' }
        }
      />
    </div>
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
