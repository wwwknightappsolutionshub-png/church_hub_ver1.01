'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink, Loader2, Trash2, Users } from 'lucide-react';
import type { CellOrgTreeDto } from '@church-hub/shared-types';
import { apiErrorMessage } from '@/lib/api-errors';
import { isOrgStructureReadyForMinisterLevel } from '@/lib/org-structure-ready';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import {
  EnterpriseHero,
  EnterpriseShell,
} from '@/components/layout/EnterpriseModuleShell';
import { MinistryCellsLeadershipNav } from '@/components/ministry-cells/MinistryCellsLeadershipNav';
import { ReplaceOrgMinisterModal } from '@/components/ministry-cells/ReplaceOrgMinisterModal';
import { OrgStructureSetupModal } from '@/components/ministry-cells/OrgStructureSetupModal';
import type { MinistryCellsContext } from '@/components/ministry-cells/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useClientListPagination } from '@/lib/hooks/use-client-list-pagination';
import { ClientListPaginationBar } from '@/components/ui/client-list-pagination-bar';

export type OrgMinisterLevel = 'province' | 'district' | 'zone';

type OrgMinisterRow = {
  id: string;
  ministerName: string;
  unitName: string;
  parentName: string | null;
  createdAt: string;
  referencePostcode: string | null;
  leaderUserId?: string | null;
  provinceId?: string | null;
};

const PAGE_META: Record<
  OrgMinisterLevel,
  { title: string; description: string; unitLabel: string; parentLabel: string }
> = {
  province: {
    title: 'Provincial Ministers',
    description: 'Primary leaders for provinces and provincial org units.',
    unitLabel: 'Province / unit',
    parentLabel: 'Coverage',
  },
  district: {
    title: 'District Ministers',
    description: 'Leaders assigned to district org units in your ladder.',
    unitLabel: 'District',
    parentLabel: 'Parent',
  },
  zone: {
    title: 'Zonal Ministers',
    description: 'Leaders assigned to zone org units in your ladder.',
    unitLabel: 'Zone',
    parentLabel: 'Parent',
  },
};

function formatDate(value?: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function OrgMinistersPage({ level }: { level: OrgMinisterLevel }) {
  const meta = PAGE_META[level];
  const router = useRouter();
  const queryClient = useQueryClient();
  const [deleteRow, setDeleteRow] = useState<OrgMinisterRow | null>(null);
  const [setupModalOpen, setSetupModalOpen] = useState(false);

  const showsNewLeaderCta =
    level === 'province' || level === 'district' || level === 'zone';

  const { data: ctx, isLoading: ctxLoading, error: ctxError } = useApiQuery<MinistryCellsContext>(
    ['ministry-cells', 'context'],
    '/ministry-cells/context',
  );

  const allowed =
    !!ctx &&
    (ctx.canManage || ctx.role === 'provincialLeader');

  const { data: orgTree } = useApiQuery<CellOrgTreeDto>(
    ['ministry-cells', 'org-hierarchy'],
    '/ministry-cells/org-hierarchy',
    {
      enabled: allowed && showsNewLeaderCta && ctx?.orgHierarchyEnabled === true,
    },
  );

  const {
    data: ministers = [],
    isLoading: ministersLoading,
    error: ministersError,
  } = useApiQuery<OrgMinisterRow[]>(
    ['ministry-cells', 'ministers', 'org', level],
    `/ministry-cells/ministers/org/${level}`,
    { enabled: allowed },
  );

  const loading = ctxLoading || (allowed && ministersLoading);
  const error = ctxError || ministersError;
  const needsOrg =
    level !== 'province' && ctx && !ctx.orgHierarchyEnabled && ministers.length === 0;
  const canDelete = ctx?.canManage === true;
  const orgReady = isOrgStructureReadyForMinisterLevel(
    level,
    ctx?.orgHierarchyEnabled,
    orgTree?.units,
  );

  const pagination = useClientListPagination(ministers, { pageSize: 25, resetKey: level });
  const pageMinisters = pagination.slice;
  const rowOffset = (pagination.page - 1) * pagination.pageSize;

  const onNewLeader = () => {
    if (orgReady) {
      router.push('/dashboard/ministry-cells?tab=org');
      return;
    }
    setSetupModalOpen(true);
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'ministers', 'org', level] });
    void queryClient.invalidateQueries({ queryKey: ['ministry-cells'] });
  };

  return (
    <EnterpriseShell>
      <EnterpriseHero
        eyebrow="Ministry/Cells"
        title={meta.title}
        description={meta.description}
        badge={
          <div className="flex w-full flex-wrap items-center gap-2 sm:justify-end">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-8 border-white/30 bg-white/10 text-white hover:bg-white/20 sm:h-9"
            >
              <Link href="/dashboard/ministry-cells">
                <ArrowLeft className="mr-1 h-4 w-4" />
                Back
              </Link>
            </Button>
            <MinistryCellsLeadershipNav className="h-8 border-white/30 bg-white/95 text-slate-900 sm:h-9" />
            {allowed && showsNewLeaderCta ? (
              <Button
                type="button"
                size="sm"
                className="h-8 gap-1 bg-amber-400 text-slate-900 hover:bg-amber-300 sm:h-9"
                onClick={onNewLeader}
              >
                + New Leader
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="w-full space-y-4 px-4 py-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-5 md:px-8">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Users className="h-4 w-4 text-primary" />
          {allowed
            ? `${ministers.length} minister${ministers.length === 1 ? '' : 's'}`
            : 'Leadership access required'}
        </p>

        {loading ? (
          <div className="flex min-h-[30vh] items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          <Card className="border-destructive/40 shadow-sm">
            <CardContent className="py-8 text-center text-sm text-destructive">
              {apiErrorMessage(error, 'Could not load ministers.')}
            </CardContent>
          </Card>
        ) : !allowed ? (
          <Card className="shadow-sm">
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Only Church Admin, Pastor, or Provincial Leader can view this roster.
            </CardContent>
          </Card>
        ) : needsOrg ? (
          <Card className="shadow-sm">
            <CardContent className="space-y-3 py-10 text-center text-sm text-muted-foreground">
              <p>Enable the org hierarchy and publish your org structure to see {meta.unitLabel.toLowerCase()} ministers here.</p>
              <Button type="button" size="sm" onClick={() => router.push('/dashboard/ministry-cells?tab=org')}>
                Open org structure
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card className="overflow-hidden shadow-sm">
            <CardContent className="p-0">
              <ul className="divide-y lg:hidden">
                {ministers.length === 0 ? (
                  <li className="px-4 py-10 text-center text-sm text-muted-foreground">
                    No {meta.unitLabel.toLowerCase()} ministers assigned yet.
                  </li>
                ) : null}
                {pageMinisters.map((row, index) => (
                  <li key={`${row.id}-${row.leaderUserId ?? index}`} className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">{row.ministerName}</p>
                        <p className="text-sm text-muted-foreground">{row.unitName}</p>
                      </div>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        #{rowOffset + index + 1}
                      </span>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                      <div>
                        <dt className="text-muted-foreground">{meta.parentLabel}</dt>
                        <dd>{row.parentName || '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Created</dt>
                        <dd>{formatDate(row.createdAt)}</dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-muted-foreground">Reference postcode</dt>
                        <dd>{row.referencePostcode || '—'}</dd>
                      </div>
                    </dl>
                    <div className="flex gap-2">
                      <Button asChild size="sm" variant="outline" className="h-9 flex-1">
                        <Link href="/dashboard/ministry-cells?tab=org">
                          <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                          Org structure
                        </Link>
                      </Button>
                      {canDelete ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-9 text-destructive"
                          onClick={() => setDeleteRow(row)}
                        >
                          <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                          Delete
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[48rem] border-collapse text-left text-sm">
                  <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-3 font-semibold">S/N</th>
                      <th className="px-3 py-3 font-semibold">Minister&apos;s name</th>
                      <th className="px-3 py-3 font-semibold">{meta.unitLabel}</th>
                      <th className="px-3 py-3 font-semibold">{meta.parentLabel}</th>
                      <th className="px-3 py-3 font-semibold">Created</th>
                      <th className="px-3 py-3 font-semibold">Postcode</th>
                      <th className="px-3 py-3 font-semibold">Org</th>
                      {canDelete ? <th className="px-3 py-3 font-semibold">Actions</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {ministers.length === 0 ? (
                      <tr>
                        <td colSpan={canDelete ? 8 : 7} className="px-3 py-10 text-center text-sm text-muted-foreground">
                          No {meta.unitLabel.toLowerCase()} ministers assigned yet.
                        </td>
                      </tr>
                    ) : (
                      pageMinisters.map((row, index) => (
                        <tr
                          key={`${row.id}-${row.leaderUserId ?? index}`}
                          className="border-t border-border/70 odd:bg-background even:bg-muted/10"
                        >
                          <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                            {rowOffset + index + 1}
                          </td>
                          <td className="px-3 py-2.5 font-medium">{row.ministerName}</td>
                          <td className="px-3 py-2.5">{row.unitName}</td>
                          <td className="px-3 py-2.5">{row.parentName || '—'}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap">{formatDate(row.createdAt)}</td>
                          <td className="px-3 py-2.5">{row.referencePostcode || '—'}</td>
                          <td className="px-3 py-2.5">
                            <Button asChild size="sm" variant="outline" className="h-8">
                              <Link href="/dashboard/ministry-cells?tab=org">
                                <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                                Open
                              </Link>
                            </Button>
                          </td>
                          {canDelete ? (
                            <td className="px-3 py-2.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 text-destructive"
                                onClick={() => setDeleteRow(row)}
                              >
                                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                                Delete
                              </Button>
                            </td>
                          ) : null}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <ClientListPaginationBar
                idPrefix={`org-ministers-${level}`}
                className="border-t border-border/60 px-4 py-3"
                page={pagination.page}
                totalPages={pagination.totalPages}
                total={pagination.total}
                pageSize={pagination.pageSize}
                onPage={pagination.setPage}
                onPageSizeChange={pagination.setPageSize}
              />
            </CardContent>
          </Card>
        )}
      </div>

      <ReplaceOrgMinisterModal
        open={!!deleteRow}
        level={level}
        row={deleteRow}
        onClose={() => setDeleteRow(null)}
        onReplaced={refresh}
      />

      <OrgStructureSetupModal open={setupModalOpen} onOpenChange={setSetupModalOpen} />
    </EnterpriseShell>
  );
}
