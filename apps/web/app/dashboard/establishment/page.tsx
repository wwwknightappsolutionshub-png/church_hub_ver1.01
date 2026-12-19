'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import type { AxiosError } from 'axios';
import {
  Download,
  Loader2,
  Plus,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import {
  FollowUpPipeline,
  type FollowUpCard,
  type ProgressAdvancePayload,
} from '@/components/follow-up/FollowUpPipeline';
import { FollowUpTable } from '@/components/follow-up/FollowUpTable';
import { FollowUpDetailPanel } from '@/components/follow-up/FollowUpDetailPanel';
import { FollowUpNewLeadSheet } from '@/components/follow-up/FollowUpNewLeadSheet';
import { FollowUpAutomationPanel } from '@/components/follow-up/FollowUpAutomationPanel';
import { useMembershipAccess } from '@/lib/hooks/use-membership-access';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { isChurchLeadershipRole } from '@/lib/session-role';
import { isEstablishmentReadOnly } from '@/lib/establishment-access';
import { isEstablishmentVolunteerManager } from '@/lib/establishment-leader';
import { FollowUpCalendar } from '@/components/follow-up/FollowUpCalendar';
import { FollowUpArchivedTable } from '@/components/follow-up/FollowUpArchivedTable';
import { EstablishmentWorkerDashboard } from '@/components/follow-up/EstablishmentWorkerDashboard';
import { EstablishmentViewOnlyList } from '@/components/follow-up/EstablishmentViewOnlyList';
import { ModuleGate } from '@/components/app/ModuleGate';
import { MODULE_DESCRIPTIONS } from '@/lib/module-descriptions';
import {
  buildFollowUpExportOptions,
  exportFollowUpPdf,
} from '@/lib/follow-up-pdf';
import { FOLLOW_UP_STAGES, STAGE_LABELS, sortByNewestFirst } from '@/lib/follow-up';
import {
  entryStageKey,
  stageJourneySeparatorClass,
  stageJourneyTabClass,
} from '@/lib/pipeline-definition';
import { usePipelineDefinition } from '@/lib/hooks/use-pipeline-definition';
import { cn } from '@/lib/utils';
import {
  EnterpriseContent,
  EnterpriseHero,
  EnterpriseShell,
  enterpriseHeroChipClass,
} from '@/components/layout/EnterpriseModuleShell';
import { Button } from '@/components/ui/button';
import {
  DASHBOARD_MODAL_OVERLAY_CN,
  dashboardModalPanelCn,
  MOBILE_TAB_BAR_INSET,
} from '@/components/ui/responsive-dashboard-modal';
import {
  DashboardOverlayPortal,
  dashboardOverlayCenterClassName,
  DASHBOARD_OVERLAY_Z,
} from '@/components/ui/dashboard-overlay-portal';
import { Input } from '@/components/ui/input';
import { FormSelect } from '@/components/ui/form-select';
import { ServiceUnitMembersPanel } from '@/components/service-units/ServiceUnitMembersPanel';

interface FollowUpStats {
  assigned?: number;
  pending: number;
  overdue: number;
  dueToday?: number;
  graduated?: number;
  remindersDue: number;
  archived?: number;
  archiveRequested?: number;
  byStage: Record<string, number>;
  accessMode?: string;
}

interface Assignee {
  id: string;
  firstName: string;
  lastName: string;
}

interface Template {
  id: string;
  name: string;
  channel: string;
  subject?: string | null;
  body: string;
}

interface PastoralNote {
  id: string;
  content: string;
  isConfidential: boolean;
  createdAt: string;
  stageAtTime?: string | null;
  kind?: string | null;
  author: { firstName: string; lastName: string };
}

function followUpErrorMessage(err: AxiosError | null) {
  const status = err?.response?.status;
  if (status === 401) return 'Session expired — please sign in again.';
  if (status === 403) return 'You do not have permission to view Establishment.';
  if (status && status >= 500) return 'Server error — check API logs.';
  return 'Could not reach the API — ensure it is running on port 4000 with Postgres.';
}

function FollowUpPageContent() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { canManageMembers } = useMembershipAccess();
  const { userRoles, establishmentAccess, isChurchStaff, establishmentLeaderUnitIds } =
    useModuleAccess();
  const isVolunteerLeader = isEstablishmentVolunteerManager(
    establishmentAccess,
    isChurchStaff,
    establishmentLeaderUnitIds,
  );
  const canExport = establishmentAccess.mode === 'manager';
  const canArchive = establishmentAccess.canArchive;
  const canRequestArchive = establishmentAccess.canRequestArchive;
  const canCreate = establishmentAccess.canCreate;
  const canAddEstablishmentMember =
    isChurchLeadershipRole(userRoles) || isVolunteerLeader;
  const canAssign = establishmentAccess.canAssign;
  const canMutate = establishmentAccess.canMutate;
  const readOnly = isEstablishmentReadOnly(establishmentAccess);
  const isManager = establishmentAccess.mode === 'manager';
  const isWorker = establishmentAccess.mode === 'worker';
  const isViewOnlyChrome =
    establishmentAccess.mode === 'viewOnly' || establishmentAccess.mode === 'wsfLeader';
  const [view, setView] = useState<'pipeline' | 'table' | 'calendar' | 'archived'>(
    'pipeline',
  );
  const { data: serviceUnits = [] } = useApiQuery<Array<{ id: string; name: string }>>(
    ['service-units'],
    '/service-units',
    { enabled: canAddEstablishmentMember },
  );
  const establishmentUnits = useMemo(() => {
    const names = new Set(['Follow-up', 'Harvesters Squad']);
    return serviceUnits.filter(
      (unit) =>
        establishmentLeaderUnitIds.includes(unit.id) ||
        (isChurchLeadershipRole(userRoles) && names.has(unit.name)),
    );
  }, [serviceUnits, establishmentLeaderUnitIds, userRoles]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const fid = searchParams.get('followUpId');
    if (fid) setSelectedId(fid);
  }, [searchParams]);
  const [showNew, setShowNew] = useState(false);
  const [showAddUnitMember, setShowAddUnitMember] = useState(false);
  useEffect(() => {
    if (!showAddUnitMember) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowAddUnitMember(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [showAddUnitMember]);
  const [addUnitId, setAddUnitId] = useState('');

  useEffect(() => {
    if (!addUnitId && establishmentUnits[0]?.id) setAddUnitId(establishmentUnits[0].id);
  }, [addUnitId, establishmentUnits]);
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [stageFilter, setStageFilter] = useState('NEW_LEAD');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filterDraftAssignee, setFilterDraftAssignee] = useState('');
  const [filterDraftFrom, setFilterDraftFrom] = useState('');
  const [filterDraftTo, setFilterDraftTo] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const filtersMenuRef = useRef<HTMLDivElement>(null);
  const stageScrollRef = useRef<HTMLDivElement>(null);
  const filtersActive = Boolean(assigneeFilter || dateFrom || dateTo);

  useEffect(() => {
    if (!exportOpen && !filtersOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (exportOpen && !exportMenuRef.current?.contains(target)) {
        setExportOpen(false);
      }
      if (filtersOpen && !filtersMenuRef.current?.contains(target)) {
        setFiltersOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setExportOpen(false);
      setFiltersOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [exportOpen, filtersOpen]);

  const listUrl = assigneeFilter
    ? `/follow-up?assignedToId=${encodeURIComponent(assigneeFilter)}`
    : '/follow-up';

  const { data, isLoading, isError, error } = useApiQuery<FollowUpCard[]>(
    ['follow-up', assigneeFilter],
    listUrl,
  );
  const { data: archivedData } = useApiQuery<FollowUpCard[]>(
    ['follow-up-archived'],
    '/follow-up?archived=1',
    { enabled: isManager && view === 'archived' },
  );
  const { data: stats } = useApiQuery<FollowUpStats>(['follow-up-stats'], '/follow-up/stats');
  const { data: assignees } = useApiQuery<Assignee[]>(['follow-up-assignees'], '/follow-up/assignees');
  const { data: templates } = useApiQuery<Template[]>(['follow-up-templates'], '/follow-up/templates');
  const {
    pipeline,
    stageKeys: resolvedStageKeys,
    labels: resolvedLabels,
  } = usePipelineDefinition({
    enabled: establishmentAccess.mode !== 'none',
  });

  const journeyStageKeys =
    resolvedStageKeys.length > 0 ? resolvedStageKeys : [...FOLLOW_UP_STAGES];
  const journeyLabels =
    Object.keys(resolvedLabels).length > 0 ? resolvedLabels : STAGE_LABELS;
  const defaultStage = entryStageKey(pipeline, journeyStageKeys[0] ?? 'NEW_LEAD');

  useEffect(() => {
    if (!journeyStageKeys.includes(stageFilter)) {
      setStageFilter(defaultStage);
    }
  }, [journeyStageKeys, stageFilter, defaultStage]);

  const exportOptions = useMemo(
    () => buildFollowUpExportOptions(pipeline),
    [pipeline],
  );
  const { data: churchMembers } = useApiQuery<
    Array<{ id: string; firstName: string; lastName: string }>
  >(['membership-members-list'], '/membership/members', {
    retry: false,
    enabled: isChurchLeadershipRole(userRoles),
  });

  const { data: selectedDetail } = useApiQuery<
    FollowUpCard & { reminders: FollowUpCard['reminders'] }
  >(['follow-up-detail', selectedId ?? ''], `/follow-up/${selectedId}`, {
    enabled: !!selectedId,
  });

  const { data: pastoralNotes } = useApiQuery<PastoralNote[]>(
    ['pastoral-notes', selectedId ?? ''],
    `/follow-up/pastoral-notes?followUpId=${selectedId}`,
    { enabled: !!selectedId, retry: false },
  );

  const filteredItems = useMemo(() => {
    const list = data ?? [];
    const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toMs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;

    const filtered = list.filter((f) => {
      if (stageFilter && f.stage !== stageFilter) return false;

      if (fromMs != null || toMs != null) {
        const raw = f.createdAt || f.dueAt;
        if (!raw) return false;
        const t = new Date(raw).getTime();
        if (Number.isNaN(t)) return false;
        if (fromMs != null && t < fromMs) return false;
        if (toMs != null && t > toMs) return false;
      }

      return true;
    });

    return sortByNewestFirst(filtered);
  }, [data, stageFilter, dateFrom, dateTo]);

  /** Stage chips use date-filtered counts (ignore stage dropdown so totals stay visible). */
  const stageSummaryItems = useMemo(() => {
    const list = data ?? [];
    const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toMs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;
    if (fromMs == null && toMs == null) return list;
    return list.filter((f) => {
      const raw = f.createdAt || f.dueAt;
      if (!raw) return false;
      const t = new Date(raw).getTime();
      if (Number.isNaN(t)) return false;
      if (fromMs != null && t < fromMs) return false;
      if (toMs != null && t > toMs) return false;
      return true;
    });
  }, [data, dateFrom, dateTo]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['follow-up'] });
    queryClient.invalidateQueries({ queryKey: ['follow-up-archived'] });
    queryClient.invalidateQueries({ queryKey: ['follow-up-stats'] });
    queryClient.invalidateQueries({ queryKey: ['follow-up-calendar'] });
    if (selectedId) {
      queryClient.invalidateQueries({ queryKey: ['follow-up-detail', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['pastoral-notes', selectedId] });
    }
  };

  const [advancing, setAdvancing] = useState(false);

  const runArchiveAction = async (
    fn: () => Promise<unknown>,
    successMsg: string,
  ) => {
    setArchiveBusy(true);
    try {
      await fn();
      toast.success(successMsg);
      refresh();
    } catch {
      toast.error('Could not update archive status');
      throw new Error('archive failed');
    } finally {
      setArchiveBusy(false);
    }
  };

  const advanceStage = async (id: string, payload: ProgressAdvancePayload) => {
    setAdvancing(true);
    try {
      if (payload.discontinueJourney) {
        await api.post(`/follow-up/${id}/discontinue-journey`, {
          whatWasDone: payload.whatWasDone,
          whatNext: payload.whatNext,
          dueAt: payload.dueAt ? new Date(payload.dueAt).toISOString() : null,
        });
        toast.success('Discontinue request sent. The unit leader will confirm archiving.');
      } else {
        await api.patch(`/follow-up/${id}/stage`, {
          stage: payload.stage,
          whatWasDone: payload.whatWasDone,
          whatNext: payload.whatNext,
          dueAt: payload.dueAt ? new Date(payload.dueAt).toISOString() : undefined,
        });
        toast.success('Advanced to next stage');
      }
      queryClient.invalidateQueries({ queryKey: ['pastoral-notes', id] });
      refresh();
    } catch {
      toast.error('Could not update stage');
      throw new Error('advance failed');
    } finally {
      setAdvancing(false);
    }
  };

  const runExport = async (scope: (typeof exportOptions)[number]['scope']) => {
    try {
      await api.post('/follow-up/export-check');
      exportFollowUpPdf(filteredItems, scope, pipeline);
      toast.success('PDF downloaded');
    } catch {
      toast.error('Export requires Admin, Pastor, or Follow-up Leader permission');
    } finally {
      setExportOpen(false);
    }
  };

  const showPipelineEmpty =
    view === 'pipeline' && !isLoading && !isError && (data?.length ?? 0) === 0;

  const establishmentViewTabs = useMemo(
    () => [
      { id: 'pipeline', label: 'Pipeline' },
      { id: 'table', label: 'Directory' },
      ...(isVolunteerLeader ? [] : [{ id: 'calendar', label: 'Calendar' }]),
      {
        id: 'archived',
        label:
          stats?.archived != null && stats.archived > 0
            ? `Archived (${stats.archived})`
            : 'Archived Leads',
      },
    ],
    [isVolunteerLeader, stats?.archived],
  );

  return (
    <EnterpriseShell>
      <EnterpriseHero
        eyebrow="Discipleship"
        title="Establishment"
        description={MODULE_DESCRIPTIONS.establishment}
        moduleTourId="establishment"
        actions={
          canCreate || canAddEstablishmentMember ? (
            <div className="flex flex-wrap gap-2">
              {canCreate ? (
                <Button size="sm" className="h-9 w-9 px-0" title="New Contact" aria-label="New Contact" onClick={() => setShowNew(true)}>
                  <Plus className="h-4 w-4" />
                </Button>
              ) : null}
              {canAddEstablishmentMember ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-9 w-9 border-white/30 bg-white/15 px-0 text-white hover:bg-white/25"
                  title="Add unit member"
                  aria-label="Add unit member"
                  onClick={() => setShowAddUnitMember(true)}
                >
                  <UserPlus className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
        badge={
          isManager ? (
            <div
              className="flex w-full max-w-full flex-wrap items-center justify-end gap-1.5 sm:max-w-none"
              role="tablist"
              aria-label="Establishment views and filters"
            >
              {establishmentViewTabs.map((tab) => (
                <Button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={view === tab.id}
                  size="sm"
                  variant="outline"
                  className={cn(
                    enterpriseHeroChipClass,
                    'h-8 rounded-md px-2.5 text-xs',
                    view === tab.id && 'border-amber-200/60 bg-amber-400/30 text-white',
                  )}
                  onClick={() => {
                    setExportOpen(false);
                    setFiltersOpen(false);
                    setView(tab.id as 'pipeline' | 'table' | 'calendar' | 'archived');
                  }}
                >
                  {tab.label}
                </Button>
              ))}
            {view !== 'calendar' && view !== 'archived' ? (
              <div className="relative z-[100]" ref={filtersMenuRef}>
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  className={cn(
                    enterpriseHeroChipClass,
                    'relative h-8 shrink-0 gap-1.5 px-2.5 text-xs sm:px-3',
                    filtersActive && 'border-amber-200/60 bg-amber-400/25',
                  )}
                  aria-expanded={filtersOpen}
                  aria-haspopup="dialog"
                  aria-label="Assignee and date filters"
                  title="Filters"
                  onClick={() => {
                    setExportOpen(false);
                    setFilterDraftAssignee(assigneeFilter);
                    setFilterDraftFrom(dateFrom);
                    setFilterDraftTo(dateTo);
                    setFiltersOpen((o) => !o);
                  }}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span className="hidden sm:inline">Filters</span>
                  {filtersActive ? (
                    <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-300" />
                  ) : null}
                </Button>
                {filtersOpen ? (
                  <DashboardOverlayPortal open lockScroll>
                    <div className={dashboardOverlayCenterClassName('bg-black/40')}>
                    <button
                      type="button"
                      className="absolute inset-0"
                      aria-label="Close filters"
                      onClick={() => setFiltersOpen(false)}
                    />
                    <div
                      role="dialog"
                      aria-label="Assignee and date filters"
                      className={cn(
                        'relative z-10 w-full max-w-sm max-h-[min(85vh,calc(100dvh-2rem))] overflow-y-auto rounded-lg border border-border bg-card p-3 shadow-lg',
                      )}
                    >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Filters
                      </p>
                      {filtersActive ? (
                        <button
                          type="button"
                          className="text-xs font-medium text-primary hover:underline"
                          onClick={() => {
                            setFilterDraftAssignee('');
                            setFilterDraftFrom('');
                            setFilterDraftTo('');
                          }}
                        >
                          Clear
                        </button>
                      ) : null}
                    </div>
                    <div className="space-y-2.5">
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-foreground">Assignee</span>
                        <FormSelect
                          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground"
                          value={filterDraftAssignee}
                          onChange={(e) => setFilterDraftAssignee(e.target.value)}
                          aria-label="Filter by assignee"
                        >
                          <option value="">All assignees</option>
                          {(assignees ?? []).map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.firstName} {a.lastName}
                            </option>
                          ))}
                        </FormSelect>
                      </label>
                      <div className="space-y-1">
                        <span className="text-xs font-medium text-foreground">Captured date</span>
                        <div className="flex items-center gap-1.5">
                          <Input
                            type="date"
                            className="h-9 min-w-0 flex-1 text-foreground [color-scheme:light] dark:[color-scheme:dark]"
                            value={filterDraftFrom}
                            onChange={(e) => setFilterDraftFrom(e.target.value)}
                            aria-label="Captured from date"
                            title="Captured from"
                          />
                          <span className="shrink-0 text-xs text-muted-foreground">to</span>
                          <Input
                            type="date"
                            className="h-9 min-w-0 flex-1 text-foreground [color-scheme:light] dark:[color-scheme:dark]"
                            value={filterDraftTo}
                            onChange={(e) => setFilterDraftTo(e.target.value)}
                            aria-label="Captured to date"
                            title="Captured to"
                          />
                        </div>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="mt-3 w-full"
                      onClick={() => {
                        setAssigneeFilter(filterDraftAssignee);
                        setDateFrom(filterDraftFrom);
                        setDateTo(filterDraftTo);
                        setFiltersOpen(false);
                      }}
                    >
                      Submit
                    </Button>
                  </div>
                    </div>
                  </DashboardOverlayPortal>
                ) : null}
              </div>
            ) : null}
            {view === 'table' && canExport ? (
              <div className="relative" ref={exportMenuRef}>
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  className={cn(enterpriseHeroChipClass, 'h-9 shrink-0 px-2 lg:px-3')}
                  aria-expanded={exportOpen}
                  aria-haspopup="menu"
                  aria-label="Export PDF"
                  onClick={() => {
                    setFiltersOpen(false);
                    setExportOpen((o) => !o);
                  }}
                  disabled={filteredItems.length === 0}
                >
                  <Download className="h-4 w-4 shrink-0 lg:mr-1.5" />
                  <span className="hidden lg:inline">Export PDF</span>
                </Button>
                {exportOpen ? (
                  <>
                    <DashboardOverlayPortal open lockScroll={false}>
                      <button
                        type="button"
                        className={cn(
                          'fixed inset-0 bg-black/40 lg:hidden',
                          DASHBOARD_OVERLAY_Z,
                        )}
                        aria-label="Close export menu"
                        onClick={() => setExportOpen(false)}
                      />
                      <div
                        role="menu"
                        className="fixed inset-x-4 z-[210] rounded-lg border border-border bg-card p-1 shadow-lg lg:hidden"
                        style={{ bottom: MOBILE_TAB_BAR_INSET }}
                      >
                        {exportOptions.map((opt) => (
                          <button
                            key={opt.label}
                            type="button"
                            role="menuitem"
                            className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
                            onClick={() => runExport(opt.scope)}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </DashboardOverlayPortal>
                    <div
                      role="menu"
                      className="absolute right-0 z-50 mt-1 hidden w-64 rounded-lg border border-border bg-card p-1 shadow-lg lg:block"
                    >
                      {exportOptions.map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          role="menuitem"
                          className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
                          onClick={() => runExport(opt.scope)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}
            </div>
          ) : undefined
        }
      />

      {isManager && view !== 'calendar' && view !== 'archived' ? (
        <nav
          className="sticky top-[calc(3rem+env(safe-area-inset-top))] z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur xl:top-16 dark:border-slate-800 dark:bg-slate-950/95"
          aria-label="Pipeline stages"
          data-tour="pipeline-stage-tabs"
        >
          <div className="w-full px-4 py-3 sm:px-6 md:px-8">
            <div className="flex w-full items-center gap-2">
              <button
                type="button"
                className="shrink-0 rounded-md p-2 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                aria-label="Scroll stages back"
                onClick={() => stageScrollRef.current?.scrollBy({ left: -120, behavior: 'smooth' })}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div
                ref={stageScrollRef}
                className="tab-scroll-hide flex min-w-0 flex-1 items-stretch gap-2 overflow-x-auto overscroll-x-contain py-1 pl-1 pr-2"
                data-testid="pipeline-stage-filters"
                data-pipeline-source={pipeline?.source ?? 'static'}
              >
                {journeyStageKeys.map((stage, index) => {
                  const n = stageSummaryItems.filter((f) => f.stage === stage).length;
                  const active = stageFilter === stage;
                  const label = journeyLabels[stage] ?? STAGE_LABELS[stage] ?? stage;
                  return (
                    <Fragment key={stage}>
                      {index > 0 ? (
                        <span
                          className={cn(
                            'mx-0.5 w-1 shrink-0 self-stretch min-h-[2.25rem] rounded-full',
                            stageJourneySeparatorClass(pipeline, stage),
                          )}
                          aria-hidden
                        />
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setStageFilter(stage)}
                        className={cn(
                          'inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap text-center transition',
                          stageJourneyTabClass(pipeline, stage, active),
                        )}
                        aria-pressed={active}
                        title={`Show: ${label}`}
                        data-stage={stage}
                      >
                        <span>
                          {label}: {n}
                        </span>
                      </button>
                    </Fragment>
                  );
                })}
              </div>
              <button
                type="button"
                className="shrink-0 rounded-md p-2 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                aria-label="Scroll stages forward"
                onClick={() => stageScrollRef.current?.scrollBy({ left: 120, behavior: 'smooth' })}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </nav>
      ) : null}

      <EnterpriseContent>
        <div data-tour="establishment-main" className="min-w-0">
        {isLoading && (
          <div className="flex flex-col items-center justify-center gap-3 py-24">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Loading Establishment…</p>
          </div>
        )}

        {isError && !isLoading && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            {followUpErrorMessage(error)}
          </div>
        )}

        {!isLoading && !isError && isWorker ? (
          <EstablishmentWorkerDashboard
            items={data ?? []}
            stats={{
              assigned: stats?.assigned ?? (data?.length ?? 0),
              pending: stats?.pending ?? 0,
              overdue: stats?.overdue ?? 0,
              dueToday: stats?.dueToday ?? 0,
              graduated: stats?.graduated ?? 0,
              byStage: stats?.byStage ?? {},
            }}
            selectedId={selectedId}
            onSelect={setSelectedId}
            pipeline={pipeline}
            onAdvance={canMutate ? advanceStage : undefined}
            advancing={advancing}
            canMutate={canMutate}
          />
        ) : null}

        {!isLoading && !isError && isViewOnlyChrome ? (
          <EstablishmentViewOnlyList
            items={data ?? []}
            selectedId={selectedId}
            onSelect={setSelectedId}
            pipeline={pipeline}
            caption={
              establishmentAccess.mode === 'wsfLeader'
                ? 'WSF contacts assigned to your fellowship — view only.'
                : 'Prayer Squad view — contacts already assigned in Establishment (read only).'
            }
          />
        ) : null}

        {!isLoading && !isError && isManager ? (
          <>
        {showPipelineEmpty && (
          <div className="mb-8 rounded-2xl bg-muted/30 p-10 text-center">
            <UserPlus className="mx-auto h-12 w-12 text-muted-foreground/50" />
            <p className="mt-4 font-heading text-lg font-semibold text-foreground">Pipeline is empty</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Add a New Contact manually or capture someone from Outreach — they appear here first.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {canCreate ? (
                <Button onClick={() => setShowNew(true)}>Add first New Contact</Button>
              ) : null}
              <Button variant="outline" asChild>
                <Link href="/dashboard/outreach">Go to Outreach</Link>
              </Button>
            </div>
          </div>
        )}

        {view === 'calendar' && (
          <FollowUpCalendar
            selectedId={selectedId}
            onSelect={setSelectedId}
            pipeline={pipeline}
          />
        )}

        {view === 'archived' && (
          <FollowUpArchivedTable
            items={(archivedData ?? []).map((f) => ({
              id: f.id,
              contactName: f.contactName,
              contactPhone: f.contactPhone,
              contactEmail: f.contactEmail,
              stage: f.stage,
              archiveReason: (f as { archiveReason?: string | null }).archiveReason,
              archivedAt: (f as { archivedAt?: string | null }).archivedAt,
              archivedBy: (f as { archivedBy?: { firstName: string; lastName: string } | null })
                .archivedBy,
            }))}
            canRecontact={canArchive}
            selectedId={selectedId}
            onSelect={setSelectedId}
            pipeline={pipeline}
            onRecontacted={refresh}
          />
        )}

        {view === 'pipeline' && !showPipelineEmpty && (
            <FollowUpPipeline
              items={filteredItems}
              overviewItems={stageSummaryItems}
              activeStage={stageFilter}
              selectedId={selectedId}
              onSelect={setSelectedId}
              pipeline={pipeline}
              canArchive={canArchive}
              canRequestArchive={canRequestArchive}
              archiveBusy={archiveBusy}
              onArchive={(id, reason) =>
                runArchiveAction(
                  () => api.post(`/follow-up/${id}/archive`, { reason }),
                  'Lead archived',
                )
              }
              onRequestArchive={(id, reason) =>
                runArchiveAction(
                  () => api.post(`/follow-up/${id}/archive-request`, { reason }),
                  'Archive request sent to leaders',
                )
              }
              onApproveArchive={(id, reason) =>
                runArchiveAction(
                  () => api.post(`/follow-up/${id}/archive-request/approve`, { reason }),
                  'Archive approved',
                )
              }
              onDeclineArchive={(id, note) =>
                runArchiveAction(
                  () => api.post(`/follow-up/${id}/archive-request/decline`, { note }),
                  'Archive request declined',
                )
              }
            />
          )}

        {view === 'table' && (
          <FollowUpTable
            items={filteredItems}
            selectedId={selectedId}
            onSelect={setSelectedId}
            pipeline={pipeline}
            onAdvance={canMutate ? advanceStage : undefined}
            advancing={advancing}
          />
        )}

        {view !== 'archived' && (
          <div className="mt-8 border-t border-border/60 pt-4">
            <FollowUpAutomationPanel />
          </div>
        )}
          </>
        ) : null}
        </div>
      </EnterpriseContent>

      {canCreate ? (
        <FollowUpNewLeadSheet
          open={showNew}
          onClose={() => setShowNew(false)}
          onSuccess={refresh}
        />
      ) : null}

      {showAddUnitMember && canAddEstablishmentMember && addUnitId
        ? createPortal(
        <div
          className={DASHBOARD_MODAL_OVERLAY_CN}
          onClick={() => setShowAddUnitMember(false)}
        >
          <div
            className={dashboardModalPanelCn('max-w-2xl overflow-y-auto p-4')}
            role="dialog"
            aria-modal="true"
            aria-label="Add establishment unit member"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="font-heading text-lg font-semibold">Add unit member</h2>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowAddUnitMember(false)}>
                Close
              </Button>
            </div>
            {establishmentUnits.length > 1 ? (
              <label className="mb-4 block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Establishment unit</span>
                <FormSelect
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={addUnitId}
                  onChange={(e) => setAddUnitId(e.target.value)}
                >
                  {establishmentUnits.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))}
                </FormSelect>
              </label>
            ) : null}
            <ServiceUnitMembersPanel
              unitId={addUnitId}
              canManage
              isOnline={() => false}
              allowAssignUnitAdmin={isChurchLeadershipRole(userRoles)}
            />
          </div>
        </div>,
        document.body,
        )
        : null}

      {selectedId && selectedDetail && (
        <FollowUpDetailPanel
          followUp={{
            ...selectedDetail,
            reminders: selectedDetail.reminders ?? [],
          }}
          assignees={assignees ?? []}
          templates={templates ?? []}
          pastoralNotes={pastoralNotes ?? []}
          members={(churchMembers ?? []).map((m) => ({
            id: m.id,
            firstName: m.firstName,
            lastName: m.lastName,
          }))}
          canManageMembers={canManageMembers && !readOnly}
          canAssign={canAssign}
          canAssignWsf={establishmentAccess.canAssignWsf}
          canMutate={canMutate}
          readOnly={readOnly}
          showStageAudit={isManager}
          pipeline={pipeline}
          onClose={() => setSelectedId(null)}
          onUpdated={refresh}
          onAdvance={canMutate ? advanceStage : undefined}
          advancing={advancing}
        />
      )}
    </EnterpriseShell>
  );
}

export default function FollowUpPage() {
  return (
    <ModuleGate gate="followUp">
      <FollowUpPageContent />
    </ModuleGate>
  );
}
