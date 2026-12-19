'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  ChevronDown,
  Key,
  Loader2,
  MapPin,
  Plus,
  Save,
  Search,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  CHURCH_TENANT_MODULE_IDS,
  CHURCH_TENANT_MODULE_LABELS,
  CreatePlatformChurchSchema,
  defaultTenantModules,
  type ChurchTenantModulesMap,
} from '@church-hub/shared-types';
import { api } from '@/lib/api';
import { refreshModuleAccess } from '@/lib/refresh-module-access';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { MODULE_DESCRIPTIONS } from '@/lib/module-descriptions';
import {
  PLATFORM_DEPT_MODULE_CODES,
  PLATFORM_DEPT_MODULE_LABELS,
  PLATFORM_DEPT_TABS,
  PLATFORM_MODULE_GROUPS,
  departmentTabLabel,
} from '@/lib/platform-tenant-module-groups';
import { PlatformConsoleShell } from '@/components/platform/PlatformConsoleShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollableTabStrip } from '@/components/ui/scrollable-tab-strip';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { FormSelect } from '@/components/ui/form-select';

interface ProvisionedStaff {
  email: string;
  role: 'ADMIN' | 'PASTOR';
  welcomeEmailSent: boolean;
  userId: string;
}

interface ChurchRow {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  country: string | null;
  isActive: boolean;
  userCount: number;
  memberCount: number;
  pastorCount: number;
  adminCount: number;
  tenantModules: ChurchTenantModulesMap;
  departmentModuleSettings?: {
    enabledModules?: Record<string, boolean>;
    tabs?: Record<string, Record<string, boolean>>;
  };
  provisionedStaff?: {
    admin?: ProvisionedStaff;
    pastor?: ProvisionedStaff;
  };
}

interface StaffUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  mustChangePassword?: boolean;
  roles: { name: string; description: string | null }[];
}

interface ChurchDetail {
  church: ChurchRow & { address?: string | null; timezone?: string };
  pastors: StaffUser[];
  admins: StaffUser[];
  allStaff: StaffUser[];
}

export default function PlatformTenantsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isPlatformOperator, hasPlatformPermission, isLoading: accessLoading } = useModuleAccess();
  const canAccess =
    isPlatformOperator && hasPlatformPermission('platform.tenants:read');
  const canWriteTenants = hasPlatformPermission('platform.tenants:write');
  const canDeleteTenants = hasPlatformPermission('platform.tenants:delete');
  const canPurgeTenants = hasPlatformPermission('platform.tenants:purge');
  const canManageTenantStaff = hasPlatformPermission('platform.tenants.staff:write');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [workspaceTab, setWorkspaceTab] = useState<'tenant' | 'modules' | 'departments' | 'staff'>(
    'tenant',
  );
  /** Accordion: only one module group open at a time (null = both collapsed). */
  const [openModuleGroup, setOpenModuleGroup] = useState<string | null>(null);
  /** Accordion: only one department open at a time. */
  const [openDept, setOpenDept] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [purgeSlug, setPurgeSlug] = useState('');
  const [purgePhrase, setPurgePhrase] = useState('');
  const [tenantQuery, setTenantQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [createForm, setCreateForm] = useState({
    name: '',
    slug: '',
    city: '',
    country: '',
    adminEmail: '',
    pastorEmail: '',
  });
  const [editForm, setEditForm] = useState({
    name: '',
    slug: '',
    city: '',
    country: '',
    isActive: true,
  });
  const [moduleDraft, setModuleDraft] = useState<ChurchTenantModulesMap>(defaultTenantModules());
  const [deptDraft, setDeptDraft] = useState<{
    enabledModules: Record<string, boolean>;
    tabs: Record<string, Record<string, boolean>>;
  }>({ enabledModules: {}, tabs: {} });

  useEffect(() => {
    if (!accessLoading && !canAccess) {
      router.replace('/dashboard');
    }
  }, [accessLoading, canAccess, router]);

  const { data: churches, isLoading } = useApiQuery<ChurchRow[]>(
    ['platform-churches'],
    '/platform/churches',
    { enabled: canAccess },
  );

  const { data: detail, isLoading: detailLoading } = useApiQuery<ChurchDetail>(
    ['platform-church', selectedId ?? ''],
    `/platform/churches/${selectedId}`,
    { enabled: !!selectedId && canAccess },
  );

  useEffect(() => {
    if (!detail?.church) return;
    setEditForm({
      name: detail.church.name,
      slug: detail.church.slug,
      city: detail.church.city ?? '',
      country: detail.church.country ?? '',
      isActive: detail.church.isActive,
    });
    setModuleDraft(detail.church.tenantModules ?? defaultTenantModules());
    setDeptDraft({
      enabledModules: { ...(detail.church.departmentModuleSettings?.enabledModules ?? {}) },
      tabs: { ...(detail.church.departmentModuleSettings?.tabs ?? {}) },
    });
  }, [detail?.church]);

  const selectedRow = useMemo(
    () => churches?.find((c) => c.id === selectedId),
    [churches, selectedId],
  );

  const filteredChurches = useMemo(() => {
    const q = tenantQuery.trim().toLowerCase();
    return (churches ?? []).filter((c) => {
      if (statusFilter === 'active' && !c.isActive) return false;
      if (statusFilter === 'inactive' && c.isActive) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        (c.city ?? '').toLowerCase().includes(q) ||
        (c.country ?? '').toLowerCase().includes(q)
      );
    });
  }, [churches, tenantQuery, statusFilter]);

  const kpis = useMemo(() => {
    const list = churches ?? [];
    return {
      total: list.length,
      active: list.filter((c) => c.isActive).length,
      members: list.reduce((n, c) => n + (c.memberCount ?? 0), 0),
      users: list.reduce((n, c) => n + (c.userCount ?? 0), 0),
    };
  }, [churches]);

  const refresh = () => {
    void refreshModuleAccess(queryClient, selectedId);
  };

  const createChurch = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = CreatePlatformChurchSchema.safeParse({
      name: createForm.name,
      slug: createForm.slug,
      adminEmail: createForm.adminEmail,
      pastorEmail: createForm.pastorEmail || undefined,
      city: createForm.city || undefined,
      country: createForm.country || undefined,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Church name, slug, and admin email are required');
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post<ChurchRow>('/platform/churches', parsed.data);
      const parts: string[] = ['Tenant created'];
      if (data.provisionedStaff?.admin) {
        parts.push(
          data.provisionedStaff.admin.welcomeEmailSent
            ? `Admin welcome email sent to ${data.provisionedStaff.admin.email}`
            : `Admin account created (${data.provisionedStaff.admin.email}) — check email logs`,
        );
      }
      if (data.provisionedStaff?.pastor) {
        parts.push(
          data.provisionedStaff.pastor.welcomeEmailSent
            ? `Lead pastor (Pastor + Admin) welcome sent to ${data.provisionedStaff.pastor.email}`
            : `Lead pastor account created (${data.provisionedStaff.pastor.email}) — check email logs`,
        );
      }
      toast.success(parts.join('. '));
      setShowCreate(false);
      setCreateForm({
        name: '',
        slug: '',
        city: '',
        country: '',
        adminEmail: '',
        pastorEmail: '',
      });
      setSelectedId(data.id);
      refresh();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not create tenant'));
    } finally {
      setBusy(false);
    }
  };

  const saveChurch = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      await api.patch(`/platform/churches/${selectedId}`, {
        name: editForm.name.trim(),
        slug: editForm.slug.trim().toLowerCase(),
        city: editForm.city.trim() || null,
        country: editForm.country.trim() || null,
        isActive: editForm.isActive,
        tenantModules: moduleDraft,
        departmentModuleSettings: deptDraft,
      });
      toast.success('Tenant saved');
      refresh();
    } catch {
      toast.error('Could not save tenant');
    } finally {
      setBusy(false);
    }
  };

  const removeChurch = async () => {
    if (!selectedId || !selectedRow) return;
    if (
      !window.confirm(
        `Deactivate "${selectedRow.name}"? Users keep their data but cannot sign in. Use Permanently delete to wipe everything.`,
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.delete<{ deactivated?: boolean; deleted?: boolean }>(
        `/platform/churches/${selectedId}`,
      );
      toast.success(
        data?.deleted
          ? 'Empty tenant deleted'
          : 'Tenant deactivated — data retained',
      );
      setSelectedId(null);
      refresh();
    } catch {
      toast.error('Could not deactivate tenant');
    } finally {
      setBusy(false);
    }
  };

  const permanentlyDeleteChurch = async () => {
    if (!selectedId || !selectedRow) return;
    setBusy(true);
    try {
      const { data } = await api.post<{
        emailsRemoved: string[];
        usersRemoved: number;
        membersRemoved: number;
      }>(`/platform/churches/${selectedId}/purge`, {
        confirmSlug: purgeSlug.trim().toLowerCase(),
        confirmPhrase: purgePhrase.trim().toUpperCase(),
      });
      toast.success(
        `Permanently deleted ${selectedRow.name} (${data.usersRemoved} users, ${data.membersRemoved} members)`,
      );
      setPurgeOpen(false);
      setPurgeSlug('');
      setPurgePhrase('');
      setSelectedId(null);
      refresh();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not permanently delete tenant'));
    } finally {
      setBusy(false);
    }
  };

  if (accessLoading || !canAccess) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <PlatformConsoleShell
      title="Tenants"
      description="Provision churches, manage staff credentials, and deactivate workspaces."
      actions={
        canWriteTenants ? (
          <Button
            size="sm"
            className="bg-white text-slate-900 hover:bg-slate-100"
            onClick={() => setShowCreate((v) => !v)}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            {showCreate ? 'Close form' : 'New tenant'}
          </Button>
        ) : undefined
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Churches', value: kpis.total },
          { label: 'Active', value: kpis.active },
          { label: 'Members', value: kpis.members },
          { label: 'User accounts', value: kpis.users },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-card"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{stat.label}</p>
            <p className="mt-1 font-heading text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
              {stat.value.toLocaleString()}
            </p>
          </div>
        ))}
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(280px,400px)_minmax(0,1fr)]">
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-card xl:sticky xl:top-20">
        <div className="space-y-3 border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Directory</h2>
            <p className="text-xs text-muted-foreground">
              {filteredChurches.length} shown
              {churches && filteredChurches.length !== churches.length
                ? ` of ${churches.length}`
                : ''}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-9 pl-8"
                placeholder="Search name, slug, city…"
                value={tenantQuery}
                onChange={(e) => setTenantQuery(e.target.value)}
              />
            </div>
            <FormSelect
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </FormSelect>
          </div>
        </div>

        {showCreate && canWriteTenants ? (
          <form
            onSubmit={createChurch}
            className="grid gap-2 border-b border-dashed border-slate-200 bg-slate-50/80 px-4 py-4 dark:border-slate-800 dark:bg-slate-950/40"
          >
            <Input
              placeholder="Church name"
              value={createForm.name}
              onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
              required
            />
            <Input
              placeholder="slug (e.g. demo-church)"
              value={createForm.slug}
              onChange={(e) => setCreateForm({ ...createForm, slug: e.target.value })}
              required
            />
            <Input
              type="email"
              placeholder="Admin email *"
              value={createForm.adminEmail}
              onChange={(e) => setCreateForm({ ...createForm, adminEmail: e.target.value })}
              required
            />
            <Input
              type="email"
              placeholder="Lead pastor email (optional)"
              value={createForm.pastorEmail}
              onChange={(e) => setCreateForm({ ...createForm, pastorEmail: e.target.value })}
              aria-describedby="platform-create-pastor-hint"
            />
            <p id="platform-create-pastor-hint" className="text-[11px] leading-relaxed text-muted-foreground">
              Lead pastor receives Pastor and Church Administrator access (Admin Reports, RTP setup, officers).
              Must be a different address than admin. Assistant pastors are added later in the church console.
            </p>
            <Input
              placeholder="City (optional)"
              value={createForm.city}
              onChange={(e) => setCreateForm({ ...createForm, city: e.target.value })}
            />
            <Input
              placeholder="Country (optional)"
              value={createForm.country}
              onChange={(e) => setCreateForm({ ...createForm, country: e.target.value })}
            />
              <div className="flex flex-col gap-2">
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Welcome emails include a temporary password. Recipients must change it on first sign-in.
              </p>
              <Button type="submit" size="sm" disabled={busy}>
                Create tenant & send welcomes
              </Button>
            </div>
          </form>
        ) : null}

        <div className="max-h-[70vh] space-y-2 overflow-y-auto p-3">
          {isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : null}
          {!isLoading && filteredChurches.length === 0 ? (
            <p className="px-2 py-10 text-center text-sm text-muted-foreground">
              No tenants match this filter.
            </p>
          ) : null}
          {filteredChurches.map((c) => {
            const selected = selectedId === c.id;
            const place = [c.city, c.country].filter(Boolean).join(', ');
            const modulesOn = CHURCH_TENANT_MODULE_IDS.filter((id) => c.tenantModules?.[id] !== false).length;
            const initials = c.name
              .split(/\s+/)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase() ?? '')
              .join('');
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSelectedId(c.id);
                  setWorkspaceTab('tenant');
                  setOpenModuleGroup(null);
                  setOpenDept(null);
                }}
                className={cn(
                  'w-full rounded-xl border px-3 py-3 text-left transition',
                  selected
                    ? 'border-slate-900 bg-slate-900 text-white shadow-sm dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                    : 'border-transparent bg-slate-50 hover:border-slate-200 hover:bg-white dark:bg-slate-900/50 dark:hover:bg-slate-900',
                  !c.isActive && !selected && 'opacity-70',
                )}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      'grid h-10 w-10 shrink-0 place-items-center rounded-lg text-xs font-semibold',
                      selected
                        ? 'bg-white/15 text-white dark:bg-slate-900/10 dark:text-slate-900'
                        : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900',
                    )}
                  >
                    {initials || 'CH'}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className="truncate font-medium">{c.name}</span>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold',
                          c.isActive
                            ? selected
                              ? 'bg-white/15'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                            : selected
                              ? 'bg-white/15'
                              : 'bg-slate-200 text-slate-600 dark:bg-slate-800',
                        )}
                      >
                        {c.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </span>
                    <span className={cn('mt-0.5 block truncate font-mono text-[11px]', selected ? 'text-white/70 dark:text-slate-600' : 'text-muted-foreground')}>
                      {c.slug}
                    </span>
                    <span className={cn('mt-2 flex items-center gap-1 text-[11px]', selected ? 'text-white/75 dark:text-slate-600' : 'text-muted-foreground')}>
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{place || 'Location not set'}</span>
                    </span>
                  </span>
                </div>
                <span className={cn('mt-3 grid grid-cols-4 gap-1 text-center text-[10px]', selected ? 'text-white/80 dark:text-slate-700' : 'text-slate-500')}>
                  {[
                    ['Pastors', c.pastorCount],
                    ['Admins', c.adminCount],
                    ['Members', c.memberCount],
                    ['Modules', modulesOn],
                  ].map(([label, value]) => (
                    <span key={String(label)} className={cn('rounded-md px-1 py-1', selected ? 'bg-white/10 dark:bg-slate-900/5' : 'bg-white dark:bg-slate-950/40')}>
                      <span className="block text-sm font-semibold tabular-nums">{value}</span>
                      {label}
                    </span>
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-card">
        <div className="border-b border-slate-200/80 bg-slate-950 px-5 py-5 text-white dark:border-slate-800">
          {!selectedId ? (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/50">Church profile</p>
              <h2 className="mt-1 font-heading text-2xl font-semibold">Select a church</h2>
              <p className="mt-1 max-w-md text-sm text-white/70">
                Choose a tenant from the directory to see its people, modules, and departments.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/50">
                  {detail?.church.slug ?? selectedRow?.slug}
                </p>
                <h2 className="mt-1 truncate font-heading text-2xl font-semibold">
                  {detail?.church.name ?? selectedRow?.name}
                </h2>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-white/70">
                  <MapPin className="h-3.5 w-3.5" />
                  {[detail?.church.city ?? selectedRow?.city, detail?.church.country ?? selectedRow?.country]
                    .filter(Boolean)
                    .join(', ') || 'Location not set'}
                  {detail?.church.timezone ? ` · ${detail.church.timezone}` : ''}
                </p>
              </div>
              <Badge variant={ (detail?.church.isActive ?? selectedRow?.isActive) ? 'default' : 'outline' } className="w-fit border-white/20 bg-white/10 text-white">
                {(detail?.church.isActive ?? selectedRow?.isActive) ? 'Active workspace' : 'Inactive'}
              </Badge>
            </div>
          )}
          {selectedId && (detail || selectedRow) ? (
            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ['Pastors', detail?.pastors.length ?? selectedRow?.pastorCount ?? 0],
                ['Admins', detail?.admins.length ?? selectedRow?.adminCount ?? 0],
                ['Members', selectedRow?.memberCount ?? 0],
                ['Users', selectedRow?.userCount ?? 0],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-xl bg-white/10 px-3 py-2">
                  <p className="text-[10px] uppercase tracking-wide text-white/55">{label}</p>
                  <p className="text-lg font-semibold tabular-nums">{value}</p>
                </div>
              ))}
            </div>
          ) : null}
        </div>
        {selectedId && detail && !detailLoading ? (
          <ScrollableTabStrip
            className="border-b border-slate-200/80 px-2 py-2 dark:border-slate-800"
            scrollerClassName="flex gap-1"
            ariaLabel="Tenant workspace"
          >
            {(
              [
                { id: 'tenant' as const, label: 'Profile' },
                { id: 'modules' as const, label: 'Modules' },
                { id: 'departments' as const, label: 'Departments' },
                { id: 'staff' as const, label: 'Staff' },
              ] as const
            ).map((t) => (
              <Button
                key={t.id}
                size="sm"
                variant={workspaceTab === t.id ? 'default' : 'ghost'}
                className="h-8 shrink-0"
                onClick={() => setWorkspaceTab(t.id)}
              >
                {t.label}
              </Button>
            ))}
          </ScrollableTabStrip>
        ) : null}
        <div className="p-4 sm:p-5">
          {!selectedId && (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
              <Building2 className="h-8 w-8 text-slate-300" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No tenant selected</p>
              <p className="max-w-sm text-xs text-muted-foreground">
                Choose a church from the directory to edit its profile, modules, departments, and staff.
              </p>
            </div>
          )}
          {selectedId && detailLoading && (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          )}
              {selectedId && detail && !detailLoading && workspaceTab === 'tenant' && (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                      Church name
                      <Input
                        value={editForm.name}
                        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                      Public slug
                      <Input
                        value={editForm.slug}
                        onChange={(e) => setEditForm({ ...editForm, slug: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                      City
                      <Input
                        value={editForm.city}
                        onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                      Country
                      <Input
                        value={editForm.country}
                        onChange={(e) => setEditForm({ ...editForm, country: e.target.value })}
                      />
                    </label>
                  </div>
                  {(detail.church.address || detail.church.timezone) ? (
                    <div className="grid gap-2 rounded-xl bg-slate-50 px-3 py-3 text-sm sm:grid-cols-2 dark:bg-slate-900/50">
                      <p>
                        <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Address</span>
                        {detail.church.address || 'Not set'}
                      </p>
                      <p>
                        <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Timezone</span>
                        {detail.church.timezone || 'Not set'}
                      </p>
                    </div>
                  ) : null}
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={editForm.isActive}
                      onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
                    />
                    Tenant active (members can sign in)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {canWriteTenants ? (
                      <Button size="sm" onClick={saveChurch} disabled={busy}>
                        <Save className="mr-1.5 h-4 w-4" />
                        Save tenant
                      </Button>
                    ) : null}
                    {canDeleteTenants ? (
                      <Button size="sm" variant="outline" onClick={removeChurch} disabled={busy}>
                        Deactivate
                      </Button>
                    ) : null}
                    {canPurgeTenants ? (
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => {
                          setPurgeOpen(true);
                          setPurgeSlug('');
                          setPurgePhrase('');
                        }}
                      >
                        <Trash2 className="mr-1.5 h-4 w-4" />
                        Permanently delete
                      </Button>
                    ) : null}
                  </div>
                  {purgeOpen && canPurgeTenants ? (
                    <div className="mt-4 space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4">
                      <p className="text-sm font-semibold text-destructive">
                        Permanent delete — irreversible
                      </p>
                      <p className="text-xs text-muted-foreground">
                        This removes the church, all members, users, emails, messages, and uploaded
                        files from the database. Type the tenant slug{' '}
                        <strong className="text-foreground">{selectedRow?.slug}</strong> and{' '}
                        <strong className="text-foreground">DELETE</strong> to confirm.
                      </p>
                      <Input
                        placeholder={`Type slug: ${selectedRow?.slug ?? ''}`}
                        value={purgeSlug}
                        onChange={(e) => setPurgeSlug(e.target.value)}
                        autoComplete="off"
                      />
                      <Input
                        placeholder='Type DELETE'
                        value={purgePhrase}
                        onChange={(e) => setPurgePhrase(e.target.value)}
                        autoComplete="off"
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={
                            busy ||
                            purgeSlug.trim().toLowerCase() !== (selectedRow?.slug ?? '').toLowerCase() ||
                            purgePhrase.trim().toUpperCase() !== 'DELETE'
                          }
                          onClick={() => void permanentlyDeleteChurch()}
                        >
                          Confirm permanent delete
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => {
                            setPurgeOpen(false);
                            setPurgeSlug('');
                            setPurgePhrase('');
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}

              {selectedId && detail && !detailLoading && workspaceTab === 'modules' && (
                <div className="space-y-2">
                  <p className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
                    Full delegation (all modules + per-user rules) lives on{' '}
                    <a
                      href={`/dashboard/ops/modules?church=${selectedId}`}
                      className="font-semibold text-primary underline-offset-2 hover:underline"
                    >
                      Platform → Modules
                    </a>
                    . You can still quick-edit tenant flags below.
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Open one section at a time. Changes save with the button below.
                  </p>
                  {PLATFORM_MODULE_GROUPS.map((group) => {
                    const open = openModuleGroup === group.title;
                    return (
                      <div key={group.title} className="overflow-hidden rounded-lg border">
                        <button
                          type="button"
                          className="flex w-full items-center justify-between bg-muted/40 px-3 py-2.5 text-left text-sm font-semibold"
                          aria-expanded={open}
                          onClick={() =>
                            setOpenModuleGroup((cur) => (cur === group.title ? null : group.title))
                          }
                        >
                          <span className="uppercase tracking-wide text-xs text-muted-foreground">
                            {group.title}
                          </span>
                          <ChevronDown
                            className={cn(
                              'h-4 w-4 text-muted-foreground transition-transform',
                              open ? 'rotate-0' : '-rotate-90',
                            )}
                          />
                        </button>
                        {open ? (
                          <div className="grid gap-1.5 p-2 sm:grid-cols-2">
                            {group.ids.map((id) => (
                              <label
                                key={id}
                                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50"
                              >
                                <input
                                  type="checkbox"
                                  checked={moduleDraft[id] !== false}
                                  onChange={(e) =>
                                    setModuleDraft({ ...moduleDraft, [id]: e.target.checked })
                                  }
                                />
                                {CHURCH_TENANT_MODULE_LABELS[id]}
                              </label>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                  <Button
                    size="sm"
                    className="mt-2"
                    onClick={saveChurch}
                    disabled={busy || !canWriteTenants}
                  >
                    Save module access
                  </Button>
                </div>
              )}

              {selectedId && detail && !detailLoading && workspaceTab === 'departments' && (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Only one department expands at a time.
                  </p>
                  {PLATFORM_DEPT_MODULE_CODES.map((code) => {
                    const enabled = deptDraft.enabledModules[code] !== false;
                    const tabs = PLATFORM_DEPT_TABS[code];
                    const open = openDept === code;
                    return (
                      <div key={code} className="overflow-hidden rounded-lg border">
                        <div className="flex items-center gap-2 bg-muted/40 px-3 py-2">
                          <input
                            type="checkbox"
                            checked={enabled}
                            onChange={(e) =>
                              setDeptDraft((prev) => ({
                                ...prev,
                                enabledModules: {
                                  ...prev.enabledModules,
                                  [code]: e.target.checked,
                                },
                              }))
                            }
                          />
                          <button
                            type="button"
                            className="flex flex-1 items-center justify-between text-left text-sm font-medium"
                            aria-expanded={open}
                            onClick={() => setOpenDept((cur) => (cur === code ? null : code))}
                          >
                            <span>{PLATFORM_DEPT_MODULE_LABELS[code]}</span>
                            <ChevronDown
                              className={cn(
                                'h-4 w-4 text-muted-foreground transition-transform',
                                open ? 'rotate-0' : '-rotate-90',
                              )}
                            />
                          </button>
                        </div>
                        {open ? (
                          <div className="grid gap-1 p-2 sm:grid-cols-3">
                            {tabs.map((tabId) => (
                              <label
                                key={`${code}-${tabId}`}
                                className="flex items-center gap-1.5 text-xs"
                              >
                                <input
                                  type="checkbox"
                                  checked={(deptDraft.tabs[code]?.[tabId] ?? true) && enabled}
                                  disabled={!enabled}
                                  onChange={(e) =>
                                    setDeptDraft((prev) => ({
                                      ...prev,
                                      tabs: {
                                        ...prev.tabs,
                                        [code]: {
                                          ...(prev.tabs[code] ?? {}),
                                          [tabId]: e.target.checked,
                                        },
                                      },
                                    }))
                                  }
                                />
                                {departmentTabLabel(code, tabId)}
                              </label>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                  <Button
                    size="sm"
                    className="mt-2"
                    onClick={saveChurch}
                    disabled={busy || !canWriteTenants}
                  >
                    Save department controls
                  </Button>
                </div>
              )}

              {selectedId && detail && !detailLoading && workspaceTab === 'staff' && (
                <div className="space-y-4">
                  {canManageTenantStaff ? (
                    <PlatformTenantStaffProvision
                      churchId={selectedId}
                      onProvisioned={refresh}
                    />
                  ) : null}
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
                        <Shield className="h-4 w-4 text-gold" />
                        Pastors ({detail.pastors.length})
                      </p>
                      <StaffList
                        users={detail.pastors}
                        churchId={selectedId}
                        onStaffChange={refresh}
                        canManage={canManageTenantStaff}
                        allowDeactivate
                      />
                    </div>
                    <div>
                      <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
                        <Users className="h-4 w-4 text-primary" />
                        Church admins ({detail.admins.length})
                      </p>
                      <StaffList
                        users={detail.admins}
                        churchId={selectedId}
                        onStaffChange={refresh}
                        canManage={canManageTenantStaff}
                        allowDeactivate
                      />
                    </div>
                  </div>
                  <div>
                    <p className="mb-2 text-sm font-semibold">
                      Other staff ({detail.allStaff.filter((u) => ![...detail.pastors, ...detail.admins].some((lead) => lead.id === u.id)).length})
                    </p>
                    <StaffList
                      users={detail.allStaff.filter((u) => ![...detail.pastors, ...detail.admins].some((lead) => lead.id === u.id))}
                      churchId={selectedId}
                      onStaffChange={refresh}
                      canManage={canManageTenantStaff}
                    />
                  </div>
                </div>
              )}
        </div>
      </div>
      </div>
    </PlatformConsoleShell>
  );
}

function PlatformTenantStaffProvision({
  churchId,
  onProvisioned,
}: {
  churchId: string;
  onProvisioned: () => void;
}) {
  const [email, setEmail] = useState('');
  const [kind, setKind] = useState<'ADMIN' | 'LEAD_PASTOR'>('ADMIN');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const norm = email.trim().toLowerCase();
    if (!norm.includes('@')) {
      toast.error('Enter a valid email');
      return;
    }
    setBusy(true);
    try {
      await api.post(`/platform/churches/${churchId}/staff`, { email: norm, kind });
      toast.success(
        kind === 'LEAD_PASTOR'
          ? `Lead pastor provisioned (${norm}) — Pastor + Admin roles`
          : `Administrator provisioned (${norm})`,
      );
      setEmail('');
      onProvisioned();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not provision staff'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-3 sm:flex-row sm:flex-wrap sm:items-end"
    >
      <div className="min-w-[12rem] flex-1">
        <label className="text-xs font-medium text-muted-foreground">New login email</label>
        <Input
          type="email"
          className="mt-1 h-9"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="pastor@church.example"
          disabled={busy}
        />
      </div>
      <div>
        <label className="text-xs font-medium text-muted-foreground">Role</label>
        <select
          className="mt-1 h-9 w-full min-w-[10rem] rounded-md border border-input bg-background px-2 text-sm"
          value={kind}
          onChange={(e) => setKind(e.target.value as 'ADMIN' | 'LEAD_PASTOR')}
          disabled={busy}
        >
          <option value="ADMIN">Church administrator</option>
          <option value="LEAD_PASTOR">Lead pastor (Pastor + Admin)</option>
        </select>
      </div>
      <Button type="submit" size="sm" disabled={busy}>
        {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
        Add account
      </Button>
    </form>
  );
}

function StaffList({
  users,
  churchId,
  onStaffChange,
  canManage = true,
  allowDeactivate = false,
}: {
  users: StaffUser[];
  churchId: string;
  onStaffChange: () => void;
  canManage?: boolean;
  allowDeactivate?: boolean;
}) {
  const [openUserId, setOpenUserId] = useState<string | null>(null);
  const [emailDrafts, setEmailDrafts] = useState<Record<string, string>>({});
  const [customPassword, setCustomPassword] = useState('');
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [notifyUser, setNotifyUser] = useState(true);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [lastTempPassword, setLastTempPassword] = useState<string | null>(null);

  if (users.length === 0) {
    return <p className="text-xs text-muted-foreground">None</p>;
  }

  const saveEmail = async (user: StaffUser) => {
    const next = (emailDrafts[user.id] ?? user.email).trim().toLowerCase();
    if (!next || !next.includes('@')) {
      toast.error('Enter a valid email address');
      return;
    }
    if (next === user.email.toLowerCase()) {
      toast.message('Email unchanged');
      return;
    }
    setBusyUserId(user.id);
    try {
      await api.patch(`/platform/churches/${churchId}/users/${user.id}/email`, {
        email: next,
      });
      toast.success(`Email updated to ${next}`);
      setEmailDrafts((d) => {
        const copy = { ...d };
        delete copy[user.id];
        return copy;
      });
      onStaffChange();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not update email'));
    } finally {
      setBusyUserId(null);
    }
  };

  const deactivateUser = async (user: StaffUser) => {
    if (
      !confirm(
        `Deactivate ${user.firstName} ${user.lastName} (${user.email})? They will lose login access immediately.`,
      )
    ) {
      return;
    }
    setBusyUserId(user.id);
    try {
      await api.post(`/platform/churches/${churchId}/users/${user.id}/deactivate`);
      toast.success('Account deactivated');
      onStaffChange();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not deactivate'));
    } finally {
      setBusyUserId(null);
    }
  };

  const resetPassword = async (user: StaffUser, generate: boolean) => {
    if (!generate && customPassword.trim().length < 8) {
      toast.error('Custom password must be at least 8 characters');
      return;
    }
    setBusyUserId(user.id);
    setLastTempPassword(null);
    try {
      const { data } = await api.post<{
        success: boolean;
        email: string;
        emailSent: boolean;
        mustChangePassword: boolean;
        temporaryPassword?: string;
      }>(`/platform/churches/${churchId}/users/${user.id}/reset-password`, {
        newPassword: generate ? undefined : customPassword.trim(),
        mustChangePassword,
        notifyUser,
      });
      if (data.temporaryPassword) {
        setLastTempPassword(data.temporaryPassword);
        toast.success(
          data.emailSent
            ? `Temporary password emailed to ${data.email}`
            : `Password reset for ${data.email} — copy the temporary password below (email not sent)`,
        );
      } else {
        toast.success(
          data.emailSent
            ? `Password updated and emailed to ${data.email}`
            : `Password updated for ${data.email}`,
        );
      }
      setCustomPassword('');
      onStaffChange();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not reset password'));
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <ul className="space-y-2">
      {users.map((u) => {
        const open = openUserId === u.id;
        const busy = busyUserId === u.id;
        const emailValue = emailDrafts[u.id] ?? u.email;
        const emailDirty = emailValue.trim().toLowerCase() !== u.email.toLowerCase();
        return (
          <li key={u.id} className="rounded-md border border-border px-3 py-2 text-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {u.firstName} {u.lastName}
                </p>
                <div className="mt-1.5 flex flex-col gap-1.5 sm:flex-row sm:items-center">
                  <Input
                    type="email"
                    className="h-8 font-mono text-[11px]"
                    value={emailValue}
                    disabled={busy || !canManage}
                    onChange={(e) =>
                      setEmailDrafts((d) => ({ ...d, [u.id]: e.target.value }))
                    }
                    aria-label={`Email for ${u.firstName} ${u.lastName}`}
                  />
                  {canManage ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="shrink-0"
                    disabled={busy || !emailDirty}
                    onClick={() => void saveEmail(u)}
                  >
                    {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
                    Save email
                  </Button>
                  ) : null}
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {u.roles.map((r) => (
                    <Badge key={r.name} variant="outline" className="text-[10px]">
                      {r.name}
                    </Badge>
                  ))}
                  {u.mustChangePassword ? (
                    <Badge variant="gold" className="text-[10px]">
                      Must change password
                    </Badge>
                  ) : null}
                </div>
              </div>
              {canManage ? (
              <div className="flex shrink-0 flex-col gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1"
                  onClick={() => {
                    setOpenUserId(open ? null : u.id);
                    setLastTempPassword(null);
                    setCustomPassword('');
                    setMustChangePassword(true);
                    setNotifyUser(true);
                  }}
                >
                  <Key className="h-3.5 w-3.5" />
                  {open ? 'Close' : 'Password'}
                </Button>
                {allowDeactivate ? (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={busy}
                    onClick={() => void deactivateUser(u)}
                  >
                    Remove access
                  </Button>
                ) : null}
              </div>
              ) : null}
            </div>

            {open ? (
              <div className="mt-3 space-y-3 rounded-md border border-dashed bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">
                  Set a new password or generate a temporary one. Active sessions are signed out.
                </p>
                <Input
                  type="text"
                  autoComplete="new-password"
                  placeholder="Custom password (optional, min 8 chars)"
                  value={customPassword}
                  onChange={(e) => setCustomPassword(e.target.value)}
                  disabled={busy}
                />
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={mustChangePassword}
                    onChange={(e) => setMustChangePassword(e.target.checked)}
                    disabled={busy}
                  />
                  Require password change on next sign-in
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={notifyUser}
                    onChange={(e) => setNotifyUser(e.target.checked)}
                    disabled={busy}
                  />
                  Email credentials to the user
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => void resetPassword(u, true)}
                  >
                    {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                    Generate temporary
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy || customPassword.trim().length < 8}
                    onClick={() => void resetPassword(u, false)}
                  >
                    Set custom password
                  </Button>
                </div>
                {lastTempPassword && openUserId === u.id ? (
                  <div className="rounded-md border border-amber-300/50 bg-amber-50 px-3 py-2 text-xs dark:bg-amber-950/40">
                    <p className="font-medium text-amber-900 dark:text-amber-100">Temporary password</p>
                    <p className="mt-1 break-all font-mono text-sm text-amber-950 dark:text-amber-50">
                      {lastTempPassword}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="mt-2"
                      onClick={async () => {
                        await navigator.clipboard.writeText(lastTempPassword);
                        toast.success('Copied to clipboard');
                      }}
                    >
                      Copy
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
