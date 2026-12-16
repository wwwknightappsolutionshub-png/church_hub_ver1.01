'use client';

import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import type {
  CellReportPackageDto,
  CellReportPackageListDto,
} from '@church-hub/shared-types';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { downloadReportPackagePdf } from '@/lib/ministry-cells-report-package-pdf';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { MinistryCellsContext } from '@/components/ministry-cells/types';

function periodLabel(pkg: { periodKind: string; periodStart: string; periodEnd: string }) {
  const from = pkg.periodStart.slice(0, 10);
  const to = pkg.periodEnd.slice(0, 10);
  return `${pkg.periodKind} · ${from} → ${to}`;
}

export function CellReportPackagesPanel({ ctx }: { ctx: MinistryCellsContext }) {
  const { churchName } = useModuleAccess();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pickedOrgUnitId, setPickedOrgUnitId] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [showReturnForm, setShowReturnForm] = useState(false);

  const { data, isLoading, refetch } = useApiQuery<CellReportPackageListDto>(
    ['ministry-cells', 'report-packages'],
    '/ministry-cells/report-packages',
  );

  const detailPath = selectedId ? `/ministry-cells/report-packages/${selectedId}` : '';
  const {
    data: detail,
    isLoading: detailLoading,
    refetch: refetchDetailQuery,
  } = useApiQuery<CellReportPackageDto>(
    ['ministry-cells', 'report-packages', selectedId ?? 'none'],
    detailPath,
    { enabled: !!selectedId },
  );

  const { data: orgTree } = useApiQuery<{
    enabled: boolean;
    units: { id: string; name: string; levelKey: string }[];
  }>(['ministry-cells', 'org-hierarchy'], '/ministry-cells/org-hierarchy', {
    enabled: !!(ctx.canComposeReportPackages && !ctx.leaderOrgUnitId),
  });
  const orgUnitId = ctx.leaderOrgUnitId ?? pickedOrgUnitId;
  const scopeRole =
    ctx.role === 'cellLeader' && ctx.hubOrgRole ? ctx.hubOrgRole : ctx.role;
  const canCompose = !!ctx.canComposeReportPackages;

  const composeAction = useMemo(() => {
    if (scopeRole === 'zonalLeader') {
      return {
        path: '/ministry-cells/report-packages/zone-weekly/compose',
        label: 'Compose zone weekly package',
      };
    }
    if (scopeRole === 'districtLeader') {
      return {
        path: '/ministry-cells/report-packages/district-quarterly/compose',
        label: 'Compose district quarterly package',
      };
    }
    if (scopeRole === 'provincialLeader') {
      return {
        path: '/ministry-cells/report-packages/province-quarterly/compose',
        label: 'Compose provincial quarterly package',
      };
    }
    if ((ctx.role === 'admin' || ctx.role === 'pastor') && orgUnitId) {
      const unit = orgTree?.units?.find((u) => u.id === orgUnitId);
      if (unit?.levelKey === 'zone') {
        return {
          path: '/ministry-cells/report-packages/zone-weekly/compose',
          label: 'Compose zone weekly',
        };
      }
      if (unit?.levelKey === 'district') {
        return {
          path: '/ministry-cells/report-packages/district-quarterly/compose',
          label: 'Compose district quarterly',
        };
      }
      if (unit?.levelKey === 'province') {
        return {
          path: '/ministry-cells/report-packages/province-quarterly/compose',
          label: 'Compose provincial quarterly',
        };
      }
    }
    return null;
  }, [scopeRole, ctx.role, orgUnitId, orgTree?.units]);

  const compose = async () => {
    if (!composeAction || !orgUnitId) {
      toast.error('Select an org unit from your leader seat to compose packages');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<CellReportPackageDto>(composeAction.path, {
        orgUnitId,
        periodStart: new Date().toISOString(),
      });
      toast.success('Draft package updated');
      setSelectedId(res.data.id);
      await refetch();
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Could not compose package'));
    } finally {
      setBusy(false);
    }
  };

  const refreshDetail = async () => {
    await refetch();
    await refetchDetailQuery();
  };

  const submit = async (packageId: string) => {
    setBusy(true);
    try {
      await api.post(`/ministry-cells/report-packages/${packageId}/submit`, {});
      toast.success('Package submitted');
      await refreshDetail();
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Could not submit package'));
    } finally {
      setBusy(false);
    }
  };

  const emailDigest = async (packageId: string) => {
    setBusy(true);
    try {
      const res = await api.post<{ emailed: number }>(
        `/ministry-cells/report-packages/${packageId}/email-digest`,
        {},
      );
      if (res.data.emailed > 0) toast.success('Digest emailed to org leader');
      else toast.message('No email sent (disabled in settings or leader has no email)');
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Could not send digest'));
    } finally {
      setBusy(false);
    }
  };

  const returnPackage = async (packageId: string) => {
    const reason = returnReason.trim();
    if (reason.length < 3) {
      toast.error('Enter a return reason (at least 3 characters)');
      return;
    }
    setBusy(true);
    try {
      await api.post(`/ministry-cells/report-packages/${packageId}/return`, { reason });
      toast.success('Package returned for revision');
      setShowReturnForm(false);
      setReturnReason('');
      await refreshDetail();
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Could not return package'));
    } finally {
      setBusy(false);
    }
  };

  const canReturnSubmittedPackage =
    !!detail &&
    detail.status === 'submitted' &&
    !ctx.isDeputy &&
    !ctx.isOrgAssistant &&
    (scopeRole === 'admin' ||
      scopeRole === 'pastor' ||
      (scopeRole === 'districtLeader' && detail.levelKey === 'zone') ||
      (scopeRole === 'provincialLeader' &&
        (detail.levelKey === 'zone' || detail.levelKey === 'district')));

  const canEmailPackageDigest =
    !!detail &&
    detail.status === 'submitted' &&
    !ctx.isDeputy &&
    !ctx.isOrgAssistant &&
    (canReturnSubmittedPackage ||
      (detail.levelKey === 'province' &&
        scopeRole === 'provincialLeader' &&
        !!ctx.leaderOrgUnitId &&
        ctx.leaderOrgUnitId === detail.orgUnitId));

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!data?.orgHierarchyEnabled) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-muted-foreground">
          Enable org hierarchy (Phase 2) before using the weekly → zonal → district → provincial
          report chain.
        </CardContent>
      </Card>
    );
  }

  const packages = data.packages ?? [];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
          <CardTitle className="text-base">Report packages</CardTitle>
          {canCompose && !ctx.leaderOrgUnitId && orgTree?.units?.length ? (
            <select
              className="mr-2 max-w-[180px] rounded border border-border bg-background px-2 py-1 text-xs"
              value={pickedOrgUnitId}
              onChange={(e) => setPickedOrgUnitId(e.target.value)}
            >
              <option value="">Org unit…</option>
              {orgTree.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.levelKey})
                </option>
              ))}
            </select>
          ) : null}
          {canCompose && composeAction ? (
            <Button size="sm" disabled={busy} onClick={compose}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : composeAction.label}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-2">
          {!packages.length ? (
            <p className="text-sm text-muted-foreground">No packages in your scope yet.</p>
          ) : null}
          {packages.map((pkg) => (
            <button
              key={pkg.id}
              type="button"
              onClick={() => setSelectedId(pkg.id)}
              className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                selectedId === pkg.id ? 'border-primary bg-muted/50' : 'border-border hover:bg-muted/30'
              }`}
            >
              <div className="font-medium">
                {pkg.orgUnitName} · {pkg.levelKey}
              </div>
              <div className="text-xs text-muted-foreground">
                {periodLabel(pkg)} · {pkg.status}
                {pkg.onBehalf ? ' · on behalf' : ''}
              </div>
            </button>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Package detail</CardTitle>
        </CardHeader>
        <CardContent>
          {!selectedId ? (
            <p className="text-sm text-muted-foreground">Select a package to inspect rolled-up items.</p>
          ) : detailLoading || !detail ? (
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
          ) : (
            <div className="space-y-3 text-sm">
              <p>
                <span className="font-medium">{detail.orgUnitName}</span> ({detail.levelKey},{' '}
                {detail.periodKind}) — {detail.status}
              </p>
              {detail.returnReason ? (
                <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-amber-950 dark:text-amber-100">
                  Returned: {detail.returnReason}
                </p>
              ) : null}
              {detail.summary?.reportCount != null ? (
                <p className="text-muted-foreground">
                  Branch weekly reports included: {String(detail.summary.reportCount)}
                </p>
              ) : null}
              {detail.summary?.weeklyPackageCount != null ? (
                <p className="text-muted-foreground">
                  Zone weekly packages included: {String(detail.summary.weeklyPackageCount)}
                </p>
              ) : null}
              <ul className="max-h-64 list-disc space-y-1 overflow-y-auto pl-5">
                {detail.items.map((item) => (
                  <li key={item.id}>
                    {item.branchName ? `${item.branchName}: ` : ''}
                    {item.label}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                {(detail.status === 'draft' || detail.status === 'returned') &&
                ctx.canComposeReportPackages ? (
                  <Button size="sm" disabled={busy} onClick={() => submit(detail.id)}>
                    {detail.status === 'returned' ? 'Resubmit package' : 'Submit package'}
                  </Button>
                ) : null}
                {detail.status === 'submitted' ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      downloadReportPackagePdf(detail, churchName?.trim() || 'Church')
                    }
                  >
                    Download PDF
                  </Button>
                ) : null}
                {canEmailPackageDigest ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => emailDigest(detail.id)}
                  >
                    {detail.levelKey === 'province'
                      ? 'Email digest to overseers'
                      : 'Email digest to parent leader'}
                  </Button>
                ) : null}
                {canReturnSubmittedPackage && !showReturnForm ? (
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => setShowReturnForm(true)}
                  >
                    Return for revision
                  </Button>
                ) : null}
              </div>
              {showReturnForm && canReturnSubmittedPackage ? (
                <div className="space-y-2 border-t pt-3">
                  <textarea
                    className="min-h-[72px] w-full rounded-md border border-border bg-background px-2 py-1 text-sm"
                    placeholder="Reason for return…"
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button size="sm" disabled={busy} onClick={() => returnPackage(detail.id)}>
                      Confirm return
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        setShowReturnForm(false);
                        setReturnReason('');
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}