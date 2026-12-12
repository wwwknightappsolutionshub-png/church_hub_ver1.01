'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Layers, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { defaultTenantModules, type ChurchTenantModulesMap } from '@church-hub/shared-types';
import { api } from '@/lib/api';
import { refreshModuleAccess } from '@/lib/refresh-module-access';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { MODULE_DESCRIPTIONS } from '@/lib/module-descriptions';
import { PlatformConsoleShell } from '@/components/platform/PlatformConsoleShell';
import {
  PlatformTenantModulesEditor,
  type DepartmentModuleDraft,
} from '@/components/platform/PlatformTenantModulesEditor';
import { PlatformModuleGrantsPanel } from '@/components/platform/PlatformModuleGrantsPanel';
import { FormSelect } from '@/components/ui/form-select';
import { SectionTabNav } from '@/components/ui/section-tab-nav';

type SummaryRow = {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  tenantModulesEnabled: number;
  tenantModulesTotal: number;
  accessRuleCount: number;
};

type ChurchDetail = {
  church: {
    id: string;
    name: string;
    tenantModules: ChurchTenantModulesMap;
    departmentModuleSettings?: DepartmentModuleDraft;
  };
};

export default function PlatformModulesPageRoot() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <PlatformModulesPage />
    </Suspense>
  );
}

function PlatformModulesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const churchFromQuery = searchParams.get('church');
  const { isPlatformOperator, hasPlatformPermission, isLoading: accessLoading } = useModuleAccess();
  const canAccess = isPlatformOperator && hasPlatformPermission('platform.tenants:read');
  const canWrite = hasPlatformPermission('platform.tenants:write');

  const [churchId, setChurchId] = useState<string | null>(churchFromQuery);
  const [tab, setTab] = useState<'tenant' | 'granular'>('tenant');
  const [moduleDraft, setModuleDraft] = useState<ChurchTenantModulesMap>(defaultTenantModules());
  const [deptDraft, setDeptDraft] = useState<DepartmentModuleDraft>({
    enabledModules: {},
    tabs: {},
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!accessLoading && !canAccess) router.replace('/dashboard');
  }, [accessLoading, canAccess, router]);

  useEffect(() => {
    if (churchFromQuery) setChurchId(churchFromQuery);
  }, [churchFromQuery]);

  const { data: summary = [], isLoading: summaryLoading } = useApiQuery<SummaryRow[]>(
    ['platform-delegation-summary'],
    '/platform/delegation/summary',
    { enabled: canAccess },
  );

  const { data: detail, isLoading: detailLoading } = useApiQuery<ChurchDetail>(
    ['platform-church', churchId ?? ''],
    `/platform/churches/${churchId}`,
    { enabled: !!churchId && canAccess },
  );

  useEffect(() => {
    if (!detail?.church) return;
    setModuleDraft(detail.church.tenantModules ?? defaultTenantModules());
    setDeptDraft({
      enabledModules: { ...(detail.church.departmentModuleSettings?.enabledModules ?? {}) },
      tabs: { ...(detail.church.departmentModuleSettings?.tabs ?? {}) },
    });
  }, [detail?.church]);

  const selectedSummary = useMemo(
    () => summary.find((s) => s.id === churchId),
    [summary, churchId],
  );

  const saveModules = async () => {
    if (!churchId) return;
    setSaving(true);
    try {
      await api.patch(`/platform/churches/${churchId}`, {
        tenantModules: moduleDraft,
        departmentModuleSettings: deptDraft,
      });
      toast.success('Module delegation saved');
      await refreshModuleAccess(queryClient, churchId);
    } catch {
      toast.error('Could not save modules');
    } finally {
      setSaving(false);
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
      title="Module delegation"
      description="Enable church-wide features and hide specific areas from members, units, or leader roles."
      actions={
        <FormSelect
          className="h-9 min-w-[220px] rounded-md border border-white/20 bg-white/10 px-2 text-sm text-white"
          value={churchId ?? ''}
          onChange={(e) => {
            const id = e.target.value || null;
            setChurchId(id);
            const url = id ? `/dashboard/platform/modules?church=${id}` : '/dashboard/platform/modules';
            router.replace(url);
          }}
        >
          <option value="" className="text-slate-900">
            Select tenant…
          </option>
          {summary.map((c) => (
            <option key={c.id} value={c.id} className="text-slate-900">
              {c.name} ({c.tenantModulesEnabled}/{c.tenantModulesTotal} on)
            </option>
          ))}
        </FormSelect>
      }
      contentClassName="space-y-6"
    >
      {summaryLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {summary.slice(0, 4).map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => {
                  setChurchId(row.id);
                  router.replace(`/dashboard/platform/modules?church=${row.id}`);
                }}
                className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-left shadow-sm transition hover:border-primary/40 dark:border-slate-800 dark:bg-card"
              >
                <p className="truncate text-sm font-semibold">{row.name}</p>
                <p className="text-[11px] text-muted-foreground">
                  {row.tenantModulesEnabled}/{row.tenantModulesTotal} modules · {row.accessRuleCount} rules
                </p>
              </button>
            ))}
          </div>

          {!churchId ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-16 text-center">
              <Layers className="h-10 w-10 text-slate-300" />
              <p className="text-sm font-medium">Choose a tenant to delegate modules</p>
              <p className="max-w-md text-xs text-muted-foreground">{MODULE_DESCRIPTIONS.platform}</p>
            </div>
          ) : detailLoading ? (
            <LoadingCenter />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">{selectedSummary?.name ?? detail?.church.name}</h2>
                  <p className="text-xs text-muted-foreground">
                    <Link href={`/dashboard/platform/tenants`} className="underline-offset-2 hover:underline">
                      Tenant workspace
                    </Link>{' '}
                    · staff & billing
                  </p>
                </div>
                <SectionTabNav
                  items={[
                    { id: 'tenant', label: 'Church modules' },
                    { id: 'granular', label: 'Per-user & unit rules' },
                  ]}
                  activeId={tab}
                  onChange={(id) => setTab(id as 'tenant' | 'granular')}
                  ariaLabel="Delegation mode"
                  size="sm"
                />
              </div>
              {tab === 'tenant' ? (
                <PlatformTenantModulesEditor
                  moduleDraft={moduleDraft}
                  setModuleDraft={setModuleDraft}
                  deptDraft={deptDraft}
                  setDeptDraft={setDeptDraft}
                  onSave={saveModules}
                  saving={saving}
                  canWrite={canWrite}
                />
              ) : (
                <PlatformModuleGrantsPanel churchId={churchId} canWrite={canWrite} />
              )}
            </div>
          )}
        </>
      )}
    </PlatformConsoleShell>
  );
}

function LoadingCenter() {
  return (
    <div className="flex justify-center py-16">
      <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
    </div>
  );
}