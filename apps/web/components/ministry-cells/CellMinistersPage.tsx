'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ExternalLink, Loader2, Plus, Users } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import {
  EnterpriseHero,
  EnterpriseShell,
} from '@/components/layout/EnterpriseModuleShell';
import { CreateCellBranchModal } from '@/components/ministry-cells/CreateCellBranchModal';
import { CreateCellMinisterModal } from '@/components/ministry-cells/CreateCellMinisterModal';
import { CreateProvinceModal } from '@/components/ministry-cells/CreateProvinceModal';
import type { MinistryCellsContext } from '@/components/ministry-cells/types';
import { MinistryCellsLeadershipNav } from '@/components/ministry-cells/MinistryCellsLeadershipNav';
import { ScrollableTabStrip } from '@/components/ui/scrollable-tab-strip';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useClientListPagination } from '@/lib/hooks/use-client-list-pagination';
import { ClientListPaginationBar } from '@/components/ui/client-list-pagination-bar';

type CellMinisterApiRow = {
  id: string;
  ministerName: string;
  cellName: string;
  createdAt: string;
  postcode: string | null;
  location: string | null;
  latestAttendance: { presentCount: number; weekStart: string } | null;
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

function formatAttendance(row: CellMinisterApiRow) {
  const latest = row.latestAttendance;
  if (!latest) return '—';
  return `${latest.presentCount} · ${formatDate(latest.weekStart)}`;
}

export function CellMinistersPage() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [showProvinceModal, setShowProvinceModal] = useState(false);
  const [showCellBranchModal, setShowCellBranchModal] = useState(false);
  const [showCellModal, setShowCellModal] = useState(false);

  const refreshMinistry = () => {
    queryClient.invalidateQueries({ queryKey: ['ministry-cells'] });
  };

  const { data: ctx, isLoading: ctxLoading, error: ctxError } = useApiQuery<MinistryCellsContext>(
    ['ministry-cells', 'context'],
    '/ministry-cells/context',
  );

  const allowed =
    !!ctx &&
    (ctx.canManage || ctx.role === 'provincialLeader');

  const {
    data: ministers = [],
    isLoading: ministersLoading,
    error: ministersError,
  } = useApiQuery<CellMinisterApiRow[]>(
    ['ministry-cells', 'ministers'],
    '/ministry-cells/ministers',
    { enabled: allowed },
  );

  const loading = ctxLoading || (allowed && ministersLoading);
  const error = ctxError || ministersError;
  const pagination = useClientListPagination(ministers, { pageSize: 25 });
  const pageMinisters = pagination.slice;
  const rowOffset = (pagination.page - 1) * pagination.pageSize;
  const canViewOrg =
    ctx?.canViewOrgStructure ?? (ctx?.role === 'admin' || ctx?.role === 'pastor');

  const openProvincialMinister = () => {
    if (ctx?.orgHierarchyEnabled && canViewOrg) {
      router.push('/dashboard/ministry-cells?tab=org');
      return;
    }
    setShowProvinceModal(true);
  };

  return (
    <EnterpriseShell>
      <EnterpriseHero
        eyebrow="Ministry/Cells"
        title="Cell Ministers"
        description="Assigned cell leaders across your church — Lookup opens the cell dashboard."
        badge={
          <ScrollableTabStrip
            tone="inverse"
            className="w-full max-w-full min-w-0 sm:w-auto"
            scrollerClassName="flex flex-nowrap items-center gap-1.5 sm:justify-end sm:gap-2"
          >
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-8 shrink-0 border-white/30 bg-white/10 px-2.5 text-white hover:bg-white/20 sm:h-9"
            >
              <Link href="/dashboard/ministry-cells">
                <ArrowLeft className="h-4 w-4 shrink-0 sm:mr-1" />
                <span className="sr-only sm:not-sr-only sm:inline">Back</span>
              </Link>
            </Button>
            <MinistryCellsLeadershipNav className="h-8 min-w-[8.5rem] shrink-0 border-white/30 bg-white/95 text-slate-900 sm:h-9" />
            {ctx?.canManage ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 shrink-0 whitespace-nowrap border-white/30 bg-white/10 px-2.5 text-white hover:bg-white/20 sm:h-9"
                  data-testid="new-cell-btn"
                  onClick={() => setShowCellBranchModal(true)}
                >
                  <Plus className="h-4 w-4 shrink-0 sm:mr-1" />
                  New Cell
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-8 shrink-0 whitespace-nowrap border-0 bg-white px-2.5 text-slate-900 hover:bg-white/90 sm:h-9"
                  data-testid="new-provincial-min-btn"
                  onClick={openProvincialMinister}
                >
                  <Plus className="h-4 w-4 shrink-0 sm:mr-1" />
                  New Provincial Min
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="h-8 shrink-0 whitespace-nowrap bg-amber-400/90 px-2.5 text-slate-900 hover:bg-amber-300 sm:h-9"
                  data-testid="new-cell-min-btn"
                  onClick={() => setShowCellModal(true)}
                >
                  <Plus className="h-4 w-4 shrink-0 sm:mr-1" />
                  New Cell Min
                </Button>
              </>
            ) : null}
          </ScrollableTabStrip>
        }
      />

      {ctx?.canManage ? (
        <>
          <CreateCellBranchModal
            open={showCellBranchModal}
            onClose={() => setShowCellBranchModal(false)}
            onCreated={refreshMinistry}
          />
          <CreateProvinceModal
            open={showProvinceModal}
            onClose={() => setShowProvinceModal(false)}
            onCreated={refreshMinistry}
          />
          <CreateCellMinisterModal
            open={showCellModal}
            onClose={() => setShowCellModal(false)}
            onCreated={refreshMinistry}
            leaderSelectEnabled
          />
        </>
      ) : null}

      <div className="w-full space-y-4 px-4 py-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-5 md:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Users className="h-4 w-4 text-primary" />
            {allowed
              ? `${ministers.length} cell minister${ministers.length === 1 ? '' : 's'}`
              : 'Leadership access required'}
          </p>
        </div>

        {loading ? (
          <div className="flex min-h-[30vh] items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          <Card className="border-destructive/40 shadow-sm">
            <CardContent className="py-8 text-center text-sm text-destructive">
              {apiErrorMessage(error, 'Could not load cell ministers.')}
            </CardContent>
          </Card>
        ) : !allowed ? (
          <Card className="shadow-sm">
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Only Church Admin, Pastor, or Provincial Leader can view the cell ministers roster.
            </CardContent>
          </Card>
        ) : (
          <Card className="overflow-hidden shadow-sm" data-testid="cell-ministers-page">
            <CardContent className="p-0">
              <ul className="divide-y lg:hidden">
                {ministers.length === 0 ? (
                  <li className="px-4 py-10 text-center text-sm text-muted-foreground" data-testid="cell-ministers-empty">
                    No cell ministers assigned yet. Use New Cell Min to assign a leader to an unassigned cell.
                  </li>
                ) : null}
                {pageMinisters.map((row, index) => (
                  <li key={row.id} className="space-y-2 p-4" data-testid="cell-minister-row">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">{row.ministerName}</p>
                        <p className="text-sm text-muted-foreground">{row.cellName}</p>
                      </div>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        #{rowOffset + index + 1}
                      </span>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                      <div>
                        <dt className="text-muted-foreground">Created</dt>
                        <dd>{formatDate(row.createdAt)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Postcode</dt>
                        <dd>{row.postcode || '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Area</dt>
                        <dd>{row.location || '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Last attendance</dt>
                        <dd>{formatAttendance(row)}</dd>
                      </div>
                    </dl>
                    <Button asChild size="sm" variant="outline" className="h-9 w-full">
                      <Link href={`/dashboard/ministry-cells?branch=${encodeURIComponent(row.id)}`}>
                        <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                        Lookup cell
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[56rem] border-collapse text-left text-sm">
                  <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-3 font-semibold">S/N</th>
                      <th className="px-3 py-3 font-semibold">Minister&apos;s Name</th>
                      <th className="px-3 py-3 font-semibold">Cell Name</th>
                      <th className="px-3 py-3 font-semibold">Created On</th>
                      <th className="px-3 py-3 font-semibold">Cell Postcode</th>
                      <th className="px-3 py-3 font-semibold">Cell Area</th>
                      <th className="px-3 py-3 font-semibold">Last Attendance</th>
                      <th className="px-3 py-3 font-semibold">Lookup</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ministers.length === 0 ? (
                      <tr data-testid="cell-ministers-empty">
                        <td
                          colSpan={8}
                          className="px-3 py-10 text-center text-sm text-muted-foreground"
                        >
                          No cell ministers assigned yet. Assign a leader when creating or editing
                          a cell — the table columns stay ready above.
                        </td>
                      </tr>
                    ) : (
                      pageMinisters.map((row, index) => (
                        <tr
                          key={row.id}
                          className="border-t border-border/70 odd:bg-background even:bg-muted/10"
                          data-testid="cell-minister-row"
                        >
                          <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                            {rowOffset + index + 1}
                          </td>
                          <td className="px-3 py-2.5 font-medium">{row.ministerName}</td>
                          <td className="px-3 py-2.5">{row.cellName}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {formatDate(row.createdAt)}
                          </td>
                          <td className="px-3 py-2.5">{row.postcode || '—'}</td>
                          <td className="px-3 py-2.5">{row.location || '—'}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {formatAttendance(row)}
                          </td>
                          <td className="px-3 py-2.5">
                            <Button asChild size="sm" variant="outline" className="h-8">
                              <Link
                                href={`/dashboard/ministry-cells?branch=${encodeURIComponent(row.id)}`}
                              >
                                <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                                Lookup
                              </Link>
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <ClientListPaginationBar
                idPrefix="cell-ministers"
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
    </EnterpriseShell>
  );
}
