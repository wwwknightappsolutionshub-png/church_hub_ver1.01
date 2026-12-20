'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import {
  AlertTriangle,
  BarChart3,
  Loader2,
  Mail,
  MapPin,
  Network,
  Plus,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  X,
  Layers,
  FileText,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  UpdateCellBranchSchema,
  type CellBranchSuggestionsResponse,
  type CellOrgTreeDto,
} from '@church-hub/shared-types';
import { api } from '@/lib/api';
import { apiErrorMessage, formatAxiosUserError } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useMediaQuery } from '@/lib/hooks/use-media-query';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { MODULE_DESCRIPTIONS } from '@/lib/module-descriptions';
import {
  EnterpriseHero,
  EnterpriseShell,
} from '@/components/layout/EnterpriseModuleShell';
import { cn } from '@/lib/utils';
import { CreateCellBranchModal } from '@/components/ministry-cells/CreateCellBranchModal';
import { CreateCellMinisterModal } from '@/components/ministry-cells/CreateCellMinisterModal';
import { CreateWsfAdminModal } from '@/components/ministry-cells/CreateWsfAdminModal';
import {
  CellBranchDetailPanel,
} from '@/components/ministry-cells/CellBranchDetailPanel';
import {
  BranchesSetupEmpty,
  CellBranchesList,
  CollapsibleCellCardsSection,
} from '@/components/ministry-cells/CellBranchesList';
import { MINISTRY_CELLS_DESKTOP_MQ } from '@/components/ministry-cells/layout';
import { MinistryCellsAnalyticsPanel } from '@/components/ministry-cells/MinistryCellsAnalyticsPanel';
import { MinistryCellsMapView } from '@/components/ministry-cells/MinistryCellsMapView';
import { MinistryCellsKpiStrip } from '@/components/ministry-cells/MinistryCellsKpiStrip';
import { CellDeputyAssignPanel } from '@/components/ministry-cells/CellDeputyAssignPanel';
import { ProvincesSetupPanel } from '@/components/ministry-cells/ProvincesSetupPanel';
import { ScrollableTabStrip } from '@/components/ui/scrollable-tab-strip';
import { DashboardOverlayPortal, DASHBOARD_OVERLAY_Z } from '@/components/ui/dashboard-overlay-portal';
import { ProvinceAttendancePanel } from '@/components/ministry-cells/ProvinceAttendancePanel';
import type {
  BranchDetail,
  BranchRow,
  FormDef,
  MinistryCellsContext,
  MinistryCellsTab,
  TeachingResource,
} from '@/components/ministry-cells/types';
import { MinistryCellsManageActions } from '@/components/ministry-cells/MinistryCellsAddMenu';
import { MinistryCellsLeadershipNav } from '@/components/ministry-cells/MinistryCellsLeadershipNav';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CellMembershipLeadsPanel } from '@/components/ministry-cells/CellMembershipLeadsPanel';
import { CellOrgHierarchyPanel } from '@/components/ministry-cells/CellOrgHierarchyPanel';
import { CellOrgRollupsPanel } from '@/components/ministry-cells/CellOrgRollupsPanel';
import { CellReportPackagesPanel } from '@/components/ministry-cells/CellReportPackagesPanel';

function apiError(err: AxiosError | null) {
  return formatAxiosUserError(err, {
    fallback: 'We could not load Ministry/Cells just now. Please try again.',
    forbidden: 'You do not have access to Ministry/Cells.',
  });
}

export function MinistryCellsApp() {
  const queryClient = useQueryClient();
  const { matches: isDesktopLayout, ready: layoutReady } = useMediaQuery(MINISTRY_CELLS_DESKTOP_MQ);
  const [tab, setTab] = useState<MinistryCellsTab>('branches');
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedProvinceId, setSelectedProvinceId] = useState<string | null>(null);
  const [selectedProvinceName, setSelectedProvinceName] = useState<string | null>(null);
  const [branchSearch, setBranchSearch] = useState('');
  const [directoryScope, setDirectoryScope] = useState<'all' | 'mapped' | 'unmapped'>('all');
  const searchParams = useSearchParams();
  const [showCreateCellBranch, setShowCreateCellBranch] = useState(false);
  const [showAssignCellMinister, setShowAssignCellMinister] = useState(false);
  const [showCreateProvince, setShowCreateProvince] = useState(false);
  const [showCreateWsfAdmin, setShowCreateWsfAdmin] = useState(false);
  const [editBranchOpen, setEditBranchOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editPostcode, setEditPostcode] = useState('');
  const [editLeaderId, setEditLeaderId] = useState('');
  const [editZoneOrgUnitId, setEditZoneOrgUnitId] = useState('');
  const [branchSaving, setBranchSaving] = useState(false);
  const [reportFormId, setReportFormId] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [digestBusy, setDigestBusy] = useState(false);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['ministry-cells'] });
    queryClient.invalidateQueries({ queryKey: ['map', 'cell'] });
  };

  const sendCellDigest = async () => {
    setDigestBusy(true);
    try {
      const res = await api.post<{ emailed: number }>('/ministry-cells/digests/weekly', {});
      const n = res.data?.emailed ?? 0;
      toast.success(
        n > 0
          ? `Cell digest emailed to ${n} recipient(s)`
          : 'Digest built but no Admin/Pastor email found',
      );
    } catch (e) {
      toast.error(apiErrorMessage(e as AxiosError, 'Could not send cell digest'));
    } finally {
      setDigestBusy(false);
    }
  };

  const { data: ctx, error: ctxError, isLoading: ctxLoading } = useApiQuery<MinistryCellsContext>(
    ['ministry-cells', 'context'],
    '/ministry-cells/context',
  );

  const { data: branches = [], isLoading: branchesLoading, error: branchesError } = useApiQuery<
    BranchRow[]
  >(['ministry-cells', 'branches'], '/ministry-cells/branches', { enabled: !!ctx && ctx.role !== 'none' });

  const orgHierarchyEnabled = ctx?.orgHierarchyEnabled === true;
  const { data: orgTree } = useApiQuery<CellOrgTreeDto>(
    ['ministry-cells', 'org-hierarchy'],
    '/ministry-cells/org-hierarchy',
    { enabled: !!ctx && ctx.role !== 'none' && orgHierarchyEnabled },
  );
  const zoneOrgOptions = useMemo(
    () => (orgTree?.units ?? []).filter((u) => u.levelKey === 'zone'),
    [orgTree?.units],
  );
  const suggestPostcode = editBranchOpen ? editPostcode.trim() : '';
  const { data: branchSuggest, isLoading: zoneSuggestLoading } = useApiQuery<CellBranchSuggestionsResponse>(
    ['ministry-cells', 'suggest-branches', suggestPostcode],
    `/ministry-cells/suggest-branches?postcode=${encodeURIComponent(suggestPostcode)}`,
    {
      enabled: editBranchOpen && orgHierarchyEnabled && suggestPostcode.length >= 5,
      staleTime: 30_000,
    },
  );

  const branchId = selectedBranchId ?? '';

  const { data: branchDetail } = useApiQuery<BranchDetail>(
    ['ministry-cells', 'branch', branchId],
    `/ministry-cells/branches/${branchId}`,
    { enabled: !!selectedBranchId },
  );

  const { data: forms = [] } = useApiQuery<FormDef[]>(
    ['ministry-cells', 'forms'],
    '/ministry-cells/forms',
    { enabled: !!ctx && ctx.role !== 'none' },
  );

  const { data: teaching = [] } = useApiQuery<TeachingResource[]>(
    ['ministry-cells', 'teaching'],
    '/ministry-cells/teaching',
    { enabled: !!ctx && ctx.role !== 'none' },
  );

  const { data: contacts } = useApiQuery<{
    leaderUserId: string | null;
    leadershipContacts: { id: string; firstName: string; lastName: string; email: string }[];
  }>(
    ['ministry-cells', 'contacts', branchId],
    `/ministry-cells/branches/${branchId}/contacts`,
    { enabled: !!selectedBranchId },
  );

  const { data: messages = [] } = useApiQuery<
    {
      id: string;
      body: string;
      createdAt: string;
      fromUser: { firstName: string; lastName: string };
      toUser: { firstName: string; lastName: string };
    }[]
  >(
    ['ministry-cells', 'messages', branchId],
    `/ministry-cells/branches/${branchId}/messages`,
    { enabled: !!selectedBranchId },
  );

  const [analyticsFrom, setAnalyticsFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 90);
    return d.toISOString().slice(0, 10);
  });
  const [analyticsTo, setAnalyticsTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [filterBranchId, setFilterBranchId] = useState('');
  const [filterLocation, setFilterLocation] = useState('');
  const [analyticsView, setAnalyticsView] = useState<
    'branch' | 'zone-monthly' | 'district-monthly'
  >('branch');

  const analyticsQuery = useMemo(() => {
    const q = new URLSearchParams();
    if (analyticsView === 'branch' && filterBranchId) q.set('branchId', filterBranchId);
    if (analyticsView === 'branch' && filterLocation) q.set('location', filterLocation);
    if (analyticsView === 'zone-monthly') {
      q.set('groupBy', 'zone');
      q.set('granularity', 'month');
    }
    if (analyticsView === 'district-monthly') {
      q.set('groupBy', 'district');
      q.set('granularity', 'month');
    }
    q.set('from', analyticsFrom);
    q.set('to', analyticsTo);
    return `/ministry-cells/analytics?${q.toString()}`;
  }, [analyticsFrom, analyticsTo, filterBranchId, filterLocation, analyticsView]);

  const { data: analytics, isLoading: analyticsLoading } = useApiQuery<{
    totals: Record<string, number>;
    branchMetrics: {
      branchId: string;
      name: string;
      location: string | null;
      memberCount: number;
      leader: string | null;
      avgAttendance: number;
      reportCompliance: number;
      incidentCount: number;
      openIncidents: number;
      prayerCount: number;
      messageCount: number;
    }[];
    attendanceTrend?: {
      branchId: string;
      weekStart: string;
      presentCount: number;
    }[];
    orgMonthlyAttendance?: {
      groupBy: 'zone' | 'district';
      granularity: 'month';
      rows: {
        orgUnitId: string;
        orgUnitName: string;
        levelKey: 'zone' | 'district';
        month: string;
        meetingCount: number;
        totalPresent: number;
        avgPresent: number;
        branchesReporting: number;
        branchCount: number;
      }[];
    };
  }>(['ministry-cells', 'analytics', analyticsQuery], analyticsQuery, {
    enabled: tab === 'analytics' && !!ctx?.canViewAnalytics,
  });

  const loading = ctxLoading || branchesLoading;
  const error = (ctxError || branchesError) as AxiosError | null;

  useEffect(() => {
    if (ctx?.role === 'cellLeader' && ctx.leaderBranchId && !selectedBranchId) {
      setSelectedBranchId(ctx.leaderBranchId);
    }
  }, [ctx, selectedBranchId]);

  useEffect(() => {
    const branchFromQuery = searchParams.get('branch')?.trim() ?? '';
    // Reject non-UUID values to avoid probing arbitrary IDs via query string.
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(branchFromQuery)) {
      setSelectedBranchId(branchFromQuery);
    }
  }, [searchParams]);

  useEffect(() => {
    const tabFromQuery = searchParams.get('tab')?.trim() ?? '';
    const allowed: MinistryCellsTab[] = [
      'branches',
      'map',
      'analytics',
      'rollups',
      'reports',
      'province',
      'leads',
      'org',
    ];
    if (allowed.includes(tabFromQuery as MinistryCellsTab)) {
      setTab(tabFromQuery as MinistryCellsTab);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!ctx) return;
    const orgScope =
      ctx.hubOrgRole ??
      (ctx.role === 'districtLeader' || ctx.role === 'zonalLeader' || ctx.role === 'provincialLeader'
        ? ctx.role
        : null);
    if (
      !ctx.canManage &&
      orgScope === 'zonalLeader' &&
      tab === 'branches'
    ) {
      setTab('map');
      return;
    }
    if (tab === 'org' && !(ctx.canViewOrgStructure ?? (ctx.canConfigureOrgLadder ?? (ctx.role === 'admin' || ctx.role === 'pastor')))) {
      setTab(orgScope === 'zonalLeader' ? 'map' : 'branches');
    }
  }, [ctx, tab]);

  useEffect(() => {
    if (ctx?.role === 'provincialLeader' && ctx.leaderProvinceId && tab === 'branches') {
      // keep branches tab; province attendance is separate tab
    }
  }, [ctx, tab]);

  useEffect(() => {
    if (!branchDetail || !editBranchOpen) return;
    setEditName(branchDetail.name);
    setEditLocation(branchDetail.location ?? '');
    setEditPostcode(branchDetail.postcode ?? '');
    setEditLeaderId(branchDetail.leader?.id ?? '');
    setEditZoneOrgUnitId(branchDetail.zoneOrgUnitId ?? '');
  }, [branchDetail, editBranchOpen]);

  const saveBranchEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranchId) return;
    const parsed = UpdateCellBranchSchema.safeParse({
      name: editName.trim(),
      location: editLocation.trim() || null,
      postcode: editPostcode.trim(),
      leaderUserId: editLeaderId || null,
      ...(orgHierarchyEnabled
        ? { zoneOrgUnitId: editZoneOrgUnitId.trim() || null }
        : {}),
    });
    if (!parsed.success) {
      toast.error(parsed.error.errors[0]?.message || 'Check the cell details');
      return;
    }
    setBranchSaving(true);
    try {
      await api.patch(`/ministry-cells/branches/${selectedBranchId}`, parsed.data);
      toast.success('Branch updated');
      setEditBranchOpen(false);
      invalidate();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })?.response?.data
          ?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || 'Failed to update branch');
    } finally {
      setBranchSaving(false);
    }
  };

  const submitReport = async () => {
    if (!selectedBranchId || !reportFormId) return;
    try {
      await api.post(`/ministry-cells/branches/${selectedBranchId}/reports`, {
        formId: reportFormId,
        payload: { highlights: 'Submitted from dashboard' },
      });
      toast.success('Report submitted');
      invalidate();
    } catch {
      toast.error('Failed to submit report');
    }
  };

  const sendMessage = async () => {
    if (!selectedBranchId || !messageBody.trim() || !contacts) return;
    const toUserId =
      ctx?.role === 'cellLeader' ? contacts.leadershipContacts[0]?.id : contacts.leaderUserId;
    if (!toUserId) {
      toast.error('No message recipient available');
      return;
    }
    try {
      await api.post(`/ministry-cells/branches/${selectedBranchId}/messages`, {
        toUserId,
        body: messageBody.trim(),
      });
      setMessageBody('');
      toast.success('Message sent');
      invalidate();
    } catch {
      toast.error('Failed to send message');
    }
  };

  const detailProps =
    ctx && branchDetail && selectedBranchId
      ? {
          ctx,
          branchDetail,
          selectedBranchId,
          forms,
          teaching,
          messages,
          editBranchOpen,
          editName,
          editLocation,
          editPostcode,
          editLeaderId,
          editZoneOrgUnitId,
          zoneOrgOptions,
          zoneSuggestions: branchSuggest?.zoneSuggestions ?? [],
          zoneSuggestLoading,
          onEditZoneOrgUnitId: setEditZoneOrgUnitId,
          orgHierarchyEnabled,
          branchSaving,
          reportFormId,
          messageBody,
          incidentCount: branches.find((b) => b.id === selectedBranchId)?.incidentCount ?? 0,
          onEditToggle: () => setEditBranchOpen((v) => !v),
          onEditName: setEditName,
          onEditLocation: setEditLocation,
          onEditPostcode: setEditPostcode,
          onEditLeaderId: setEditLeaderId,
          onSaveBranch: saveBranchEdit,
          onReportFormId: setReportFormId,
          onSubmitReport: submitReport,
          onMessageBody: setMessageBody,
          onSendMessage: sendMessage,
          onChanged: invalidate,
        }
      : null;

  const searchFilteredBranches = useMemo(() => {
    const q = branchSearch.trim().toLowerCase().replace(/\s+/g, '');
    if (!q) return branches;
    return branches.filter((b) => {
      const name = b.name.toLowerCase();
      const location = (b.location ?? '').toLowerCase();
      const leader = (b.leader?.name ?? '').toLowerCase();
      const postcode = (b.postcode ?? '').toLowerCase().replace(/\s+/g, '');
      const province = (b.province?.name ?? '').toLowerCase();
      return (
        name.includes(q) ||
        location.includes(q) ||
        leader.includes(q) ||
        postcode.includes(q) ||
        province.includes(q) ||
        name.includes(branchSearch.trim().toLowerCase()) ||
        location.includes(branchSearch.trim().toLowerCase())
      );
    });
  }, [branches, branchSearch]);

  const mappedCells = useMemo(() => {
    const withProvince = searchFilteredBranches.filter((b) => b.provinceId);
    if (!selectedProvinceId) return withProvince;
    return withProvince.filter((b) => b.provinceId === selectedProvinceId);
  }, [searchFilteredBranches, selectedProvinceId]);

  const unmappedCells = useMemo(
    () => searchFilteredBranches.filter((b) => !b.provinceId),
    [searchFilteredBranches],
  );

  const directoryCells = useMemo(() => {
    if (selectedProvinceId) return mappedCells;
    if (directoryScope === 'mapped') return mappedCells;
    if (directoryScope === 'unmapped') return unmappedCells;
    return searchFilteredBranches;
  }, [
    selectedProvinceId,
    directoryScope,
    mappedCells,
    unmappedCells,
    searchFilteredBranches,
  ]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !ctx || ctx.role === 'none') {
    return (
      <Card className="border-destructive/40 shadow-sm">
        <CardContent className="flex flex-col items-center gap-4 px-4 py-12 text-center">
          <AlertTriangle className="h-10 w-10 text-destructive" />
          <p className="text-sm text-muted-foreground">
            {ctx?.role === 'none' && !error
              ? 'Ministry/Cells is limited to church Admin, Pastor, Provincial Leader, and assigned cell roles.'
              : apiError(error)}
          </p>
          <Button variant="outline" className="h-11" onClick={() => invalidate()}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const isCellWorkspace = ctx.role === 'cellLeader' && !ctx.hubOrgRole;
  const orgHubScope =
    ctx.hubOrgRole ??
    (ctx.role === 'districtLeader' || ctx.role === 'zonalLeader' || ctx.role === 'provincialLeader'
      ? ctx.role
      : null);
  const isOrgHubLeader = !ctx.canManage && orgHubScope != null;
  const zonalOnlyHub = isOrgHubLeader && orgHubScope === 'zonalLeader';
  const canViewLeads = !!ctx.canViewLeads;
  const canViewOrgRollups = !!ctx.canViewOrgRollups;
  const canViewReportPackages = !!ctx.canViewReportPackages;
  const canConfigureOrg = ctx.canConfigureOrgLadder ?? (ctx.role === 'admin' || ctx.role === 'pastor');
  const canViewOrg = ctx.canViewOrgStructure ?? canConfigureOrg;
  const hubProvincial =
    ctx.role === 'provincialLeader' || ctx.hubOrgRole === 'provincialLeader';
  const canReparentOrg =
    ctx.role === 'admin' ||
    ctx.role === 'pastor' ||
    (hubProvincial && !ctx.isDeputy && !ctx.isOrgAssistant);
  const canDragDropOrg = !!ctx.canConfigureOrgLadder;
  const mapTab = { id: 'map' as const, label: 'Cell map', icon: MapPin };
  const tabs = isCellWorkspace
    ? [
        { id: 'branches' as const, label: 'My cell', icon: Network },
        mapTab,
      ]
    : [
        ...(zonalOnlyHub ? [] : [{ id: 'branches' as const, label: 'All Cells', icon: Network }]),
        mapTab,
        ...(ctx.canViewAnalytics
          ? [{ id: 'analytics' as const, label: 'Performance Analytics', icon: BarChart3 }]
          : []),
        ...(canViewOrgRollups
          ? [{ id: 'rollups' as const, label: 'Area rollups', icon: Layers }]
          : []),
        ...(canViewReportPackages
          ? [{ id: 'reports' as const, label: 'Report packages', icon: FileText }]
          : []),
        ...(hubProvincial && ctx.leaderProvinceId
          ? [{ id: 'province' as const, label: 'Province attendance', icon: BarChart3 }]
          : []),
        ...(canViewLeads
          ? [{ id: 'leads' as const, label: 'Cell Membership Leads', icon: UserPlus }]
          : []),
        ...(canViewOrg ? [{ id: 'org' as const, label: 'Org structure', icon: Layers }] : []),
      ];

  const showBranchDetail = Boolean(selectedBranchId && branchDetail && detailProps);
  const useDesktopLayout = layoutReady && isDesktopLayout;
  const showMobileOverlay =
    showBranchDetail && layoutReady && !isDesktopLayout && !isCellWorkspace;
  const showWorkspace =
    Boolean(isCellWorkspace && showBranchDetail) ||
    (showBranchDetail && (useDesktopLayout || showMobileOverlay));
  const showBranchGrid =
    tab === 'branches' &&
    !isCellWorkspace &&
    (!showWorkspace || (useDesktopLayout && !showBranchDetail));
  const branchOptions = branches.map((b) => ({ id: b.id, name: b.name }));

  const workspaceProps = detailProps
    ? {
        ...detailProps,
        branchOptions,
        onSwitchBranch: setSelectedBranchId,
        ...(isCellWorkspace ? { onClose: undefined as undefined } : {}),
      }
    : null;

  return (
    <EnterpriseShell>
      <EnterpriseHero
        eyebrow="Ministry"
        title="Ministry/Cells"
        moduleTourId="ministryCells"
        description={MODULE_DESCRIPTIONS.ministryCells}
        badge={
          isCellWorkspace ? undefined : (
          <div className="flex flex-nowrap items-center gap-1.5">
            {ctx.canManage ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-9 shrink-0 border-white/30 bg-white/10 text-white hover:bg-white/20"
                data-testid="new-cell-btn"
                onClick={() => setShowCreateCellBranch(true)}
              >
                <Plus className="mr-1.5 h-4 w-4 shrink-0" />
                New Cell
              </Button>
            ) : null}
            {ctx.canManage ? (
              <Button
                size="sm"
                variant="secondary"
                className="h-9 shrink-0 border-0 bg-amber-400/90 text-slate-900 hover:bg-amber-300"
                disabled={digestBusy}
                onClick={() => void sendCellDigest()}
              >
                {digestBusy ? (
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                ) : (
                  <Mail className="mr-1.5 h-4 w-4 shrink-0" />
                )}
                Push Reports
              </Button>
            ) : null}
          </div>
          )
        }
      />

      {!isCellWorkspace ? (
        <div className="border-b border-white/10 bg-[#0b1220] px-2 py-1.5 sm:px-4 sm:py-2 md:px-6">
          <ScrollableTabStrip
            tone="inverse"
            ariaLabel="Ministry/Cells views"
            scrollerClassName="flex flex-nowrap items-center gap-1 px-1 sm:gap-1.5 sm:px-2"
          >
            {tabs.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  aria-pressed={active}
                  data-tour={t.id === 'map' ? 'cells-map-tab' : undefined}
                  className={cn(
                    'inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-md px-3 text-sm font-medium transition',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50',
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'bg-white/10 text-white/85 hover:bg-white/18 hover:text-white',
                  )}
                >
                  {t.label}
                </button>
              );
            })}
          </ScrollableTabStrip>
        </div>
      ) : null}

      <div className="w-full space-y-3 px-4 py-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:space-y-4 sm:px-6 sm:py-5 md:px-8">
      {tab === 'branches' && (
        <div className="space-y-5">
          {!isCellWorkspace && !showWorkspace && (
            <div className="flex flex-col gap-2 sm:gap-3">
              <MinistryCellsKpiStrip
                branches={branches}
                omitIncidentsAndUnassigned={isOrgHubLeader}
              />
              {ctx.canManage && (
                <ScrollableTabStrip
                  className="max-sm:-mx-1"
                  scrollerClassName="flex flex-nowrap items-center gap-1.5 px-1"
                >
                  <MinistryCellsLeadershipNav />
                  <MinistryCellsManageActions
                    onAddCellMinister={() => setShowAssignCellMinister(true)}
                    onAddProvincialMinister={() => {
                      if (orgHierarchyEnabled && canViewOrg) setTab('org');
                      else setShowCreateProvince(true);
                    }}
                    wsfSecretaryAssigned={ctx.wsfSecretaryAssigned === true}
                    onAddWsfAdmin={
                      canConfigureOrg ? () => setShowCreateWsfAdmin(true) : undefined
                    }
                  />
                </ScrollableTabStrip>
              )}
            </div>
          )}

          {ctx.canManage ? (
            <>
              <CreateCellBranchModal
                open={showCreateCellBranch}
                onClose={() => setShowCreateCellBranch(false)}
                onCreated={invalidate}
              />
              <CreateCellMinisterModal
                open={showAssignCellMinister}
                onClose={() => setShowAssignCellMinister(false)}
                onCreated={invalidate}
                leaderSelectEnabled={ctx.canManage}
              />
              <CreateWsfAdminModal
                open={showCreateWsfAdmin}
                onClose={() => setShowCreateWsfAdmin(false)}
              />
            </>
          ) : null}

          {showBranchGrid && !showWorkspace && !ctx.canManage && (
            <CellBranchesList
              branches={branches}
              selectedBranchId={selectedBranchId}
              onSelectBranch={setSelectedBranchId}
              canManage={ctx.canManage}
              search={branchSearch}
              onSearchChange={setBranchSearch}
            />
          )}

          {isCellWorkspace && workspaceProps ? (
            <CellBranchDetailPanel {...workspaceProps} />
          ) : null}

          {!isCellWorkspace && showWorkspace && workspaceProps && useDesktopLayout && (
            <CellBranchDetailPanel
              {...workspaceProps}
              onClose={() => setSelectedBranchId(null)}
            />
          )}

          {!isCellWorkspace && showMobileOverlay && workspaceProps && (
            <DashboardOverlayPortal open={showMobileOverlay} lockScroll>
              <div className={cn('fixed inset-0 flex flex-col bg-background', DASHBOARD_OVERLAY_Z)}>
                <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(0.5rem,env(safe-area-inset-top))]">
                  <CellBranchDetailPanel
                    {...workspaceProps}
                    onClose={() => setSelectedBranchId(null)}
                  />
                </div>
              </div>
            </DashboardOverlayPortal>
          )}

          {isCellWorkspace && !workspaceProps ? (
            <p className="py-8 text-sm text-muted-foreground">
              Loading your cell workspace…
            </p>
          ) : null}

          {ctx.canManage && !showWorkspace && (
            <div className="space-y-3 sm:space-y-4">
              <div className="flex flex-col gap-2 border-y border-border/60 py-2 sm:gap-3 sm:py-3 lg:flex-row lg:items-center lg:justify-between">
                <ProvincesSetupPanel
                  variant="bar"
                  hideCreateChip
                  onChanged={invalidate}
                  selectedProvinceId={selectedProvinceId}
                  onSelectProvince={(province) => {
                    setSelectedProvinceId(province?.id ?? null);
                    setSelectedProvinceName(province?.name ?? null);
                  }}
                  createOpen={showCreateProvince}
                  onCreateOpenChange={setShowCreateProvince}
                />
                <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center lg:justify-end">
                  {!selectedProvinceId ? (
                    <div
                      className="inline-flex h-9 shrink-0 items-center gap-0.5"
                      role="group"
                      aria-label="Directory scope"
                    >
                      {(
                        [
                          ['all', 'All'],
                          ['mapped', 'Mapped'],
                          ['unmapped', 'Unmapped'],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={
                            directoryScope === value
                              ? 'rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white'
                              : 'rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                          }
                          onClick={() => setDirectoryScope(value)}
                          aria-pressed={directoryScope === value}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Showing {selectedProvinceName ?? 'province'}
                    </p>
                  )}
                  <div className="relative w-full min-w-0 sm:w-56">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={branchSearch}
                      onChange={(e) => setBranchSearch(e.target.value)}
                      placeholder="Search name or postcode…"
                      className="h-9 border-border/70 bg-background pl-9"
                      aria-label="Search cell branches by name or postcode"
                    />
                  </div>
                </div>
              </div>

              {showBranchGrid ? (
                <div className="min-w-0" data-tour="ministry-cells-directory">
                  <CollapsibleCellCardsSection
                    key={selectedProvinceId ?? directoryScope}
                    title={
                      selectedProvinceId
                        ? selectedProvinceName ?? 'Province cells'
                        : directoryScope === 'mapped'
                          ? 'Mapped cells'
                          : directoryScope === 'unmapped'
                            ? 'Unmapped cells'
                            : 'Cells'
                    }
                    branches={directoryCells}
                    selectedBranchId={selectedBranchId}
                    onSelectBranch={setSelectedBranchId}
                    emptyMessage={
                      selectedProvinceId
                        ? 'No cells mapped to this province yet.'
                        : directoryScope === 'unmapped'
                          ? 'All cells are mapped to a province.'
                          : branchSearch.trim()
                            ? 'No cells match that search.'
                            : 'No cells yet. Add a new cell to get started.'
                    }
                    emptyAction={
                      <BranchesSetupEmpty
                        filtered={
                          Boolean(selectedProvinceId) ||
                          directoryScope !== 'all' ||
                          Boolean(branchSearch.trim())
                        }
                        onAddCell={() => setShowCreateCellBranch(true)}
                        onAssignMinister={() => setShowAssignCellMinister(true)}
                        onCreateProvince={() => {
                          if (orgHierarchyEnabled && canViewOrg) setTab('org');
                          else setShowCreateProvince(true);
                        }}
                      />
                    }
                    paginationResetKey={`${selectedProvinceId ?? ''}-${directoryScope}-${branchSearch}`}
                    showMapControls
                    onMapChanged={invalidate}
                    compact
                  />
                </div>
              ) : (
                <p className="py-8 text-sm text-muted-foreground">
                  Open a cell from the directory to manage it.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'map' && <MinistryCellsMapView />}

      {tab === 'province' && hubProvincial && ctx.leaderProvinceId && (
        <div className="space-y-4">
          {!ctx.isDeputy ? (
            <CellDeputyAssignPanel
              scope="province"
              scopeId={ctx.leaderProvinceId}
              canAssign={!!ctx.canAssignDeputies}
              canRemove={!!ctx.canRemoveDeputies}
            />
          ) : null}
          <div data-tour="ministry-cells-attendance">
            <ProvinceAttendancePanel provinceId={ctx.leaderProvinceId} />
          </div>
        </div>
      )}

      {tab === 'leads' && canViewLeads ? <CellMembershipLeadsPanel /> : null}

      {tab === 'rollups' && canViewOrgRollups ? <CellOrgRollupsPanel /> : null}

      {tab === 'reports' && canViewReportPackages ? (
        <CellReportPackagesPanel ctx={ctx} />
      ) : null}

      {tab === 'org' && canViewOrg ? (
        <CellOrgHierarchyPanel
          canConfigure={canConfigureOrg}
          canReparent={canReparentOrg}
          canDragDrop={canDragDropOrg}
          canRunSetupWizard={!!ctx.canRunOrgSetupWizard}
          branches={branches}
          onBranchesChanged={async () => {
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'branches'] }),
              queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'org-hierarchy'] }),
              queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'context'] }),
              queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'org-setup-wizard'] }),
            ]);
          }}
        />
      ) : null}

      {tab === 'analytics' && ctx.canViewAnalytics && (
        <MinistryCellsAnalyticsPanel
          branches={branches}
          orgHierarchyEnabled={!!ctx.orgHierarchyEnabled}
          analyticsView={analyticsView}
          onAnalyticsViewChange={setAnalyticsView}
          analyticsFrom={analyticsFrom}
          analyticsTo={analyticsTo}
          filterBranchId={filterBranchId}
          filterLocation={filterLocation}
          onAnalyticsFrom={setAnalyticsFrom}
          onAnalyticsTo={setAnalyticsTo}
          onFilterBranchId={setFilterBranchId}
          onFilterLocation={setFilterLocation}
          analytics={analytics}
          loading={analyticsLoading}
        />
      )}
      </div>
    </EnterpriseShell>
  );
}

export function MinistryCellsPageShell() {
  const { enabledModules, isLoading } = useModuleAccess();
  const moduleOn = enabledModules?.ministryCells !== false;

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!moduleOn) {
    return (
      <Card className="mx-4 shadow-sm">
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          Ministry/Cells is not enabled for your church. Contact your platform administrator.
        </CardContent>
      </Card>
    );
  }

  return <MinistryCellsApp />;
}
