'use client';

import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { CellPersonPicker } from '@/components/ministry-cells/CellPersonPicker';
import type { OrgMinisterLevel } from '@/components/ministry-cells/OrgMinistersPage';
import { Button } from '@/components/ui/button';
import {
  DashboardOverlayPortal,
  dashboardModalPanelClassName,
  dashboardOverlayCenterClassName,
} from '@/components/ui/dashboard-overlay-portal';

const LEVEL_COPY: Record<
  OrgMinisterLevel,
  { title: string; role: string; unit: string }
> = {
  province: {
    title: 'Delete provincial minister',
    role: 'provincial minister',
    unit: 'province',
  },
  district: {
    title: 'Delete district minister',
    role: 'district minister',
    unit: 'district',
  },
  zone: {
    title: 'Delete zonal minister',
    role: 'zonal minister',
    unit: 'zone',
  },
};

export function ReplaceOrgMinisterModal({
  open,
  level,
  row,
  onClose,
  onReplaced,
}: {
  open: boolean;
  level: OrgMinisterLevel;
  row: {
    id: string;
    ministerName: string;
    unitName: string;
    leaderUserId?: string | null;
    provinceId?: string | null;
  } | null;
  onClose: () => void;
  onReplaced: () => void;
}) {
  const copy = LEVEL_COPY[level];
  const [replacementUserId, setReplacementUserId] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setReplacementUserId('');
    if (!open) setBusy(false);
  }, [open, row?.id]);

  if (!row) return null;

  const handleClose = () => {
    if (busy) return;
    setReplacementUserId('');
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replacementUserId) {
      toast.error(`Assign a new ${copy.role} before removing the current one.`);
      return;
    }
    if (row.leaderUserId && replacementUserId === row.leaderUserId) {
      toast.error(`Choose a different person to replace this ${copy.role}.`);
      return;
    }
    setBusy(true);
    try {
      await api.post(`/ministry-cells/ministers/org/${level}/${row.id}/replace`, {
        replacementUserId,
      });
      toast.success(`${copy.role[0].toUpperCase()}${copy.role.slice(1)} replaced`);
      setReplacementUserId('');
      onReplaced();
      onClose();
    } catch (err: unknown) {
      toast.error(apiErrorMessage(err, `Could not replace this ${copy.role}`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <DashboardOverlayPortal open={open} lockScroll>
      <div className={dashboardOverlayCenterClassName('bg-black/40')} onClick={handleClose}>
      <div
        className={dashboardModalPanelClassName()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="replace-org-minister-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div>
            <h2 id="replace-org-minister-title" className="text-base font-semibold">
              {copy.title}
            </h2>
            <p className="text-xs text-muted-foreground">
              {row.ministerName} will be removed as {copy.role} of {row.unitName}. The {copy.unit} stays
              in place. Assign a replacement before you continue.
            </p>
          </div>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            aria-label="Close"
            onClick={handleClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => void submit(e)}>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            <div className="rounded-lg border border-amber-300/70 bg-amber-50/70 px-3 py-2 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
              This removes {row.ministerName} from this {copy.unit}. A new {copy.role} is required.
            </div>
            <CellPersonPicker
              idPrefix={`replace-${level}-minister`}
              label={`New ${copy.role}`}
              value={replacementUserId}
              onChange={setReplacementUserId}
              disabled={busy}
              fullWidth
              excludeUserId={row.leaderUserId ?? undefined}
              provincialDirectoryOnly
              directoryModeLabel="Add from Directory"
              addNewModeLabel="Add new member"
              addNew={
                level === 'province'
                  ? 'provincial-minister'
                  : level === 'district'
                    ? 'district-minister'
                    : 'zonal-minister'
              }
              source={
                level === 'province'
                  ? { type: 'provincial', excludeProvinceId: row.provinceId ?? row.id }
                  : level === 'district'
                    ? { type: 'district', excludeOrgUnitId: row.id }
                    : { type: 'zone', excludeOrgUnitId: row.id }
              }
            />
            <p className="text-xs text-muted-foreground">
              {level === 'province'
                ? 'Directory lists only Provincial Minister (or legacy provincial leader) roles. Use Add new member to invite someone new.'
                : level === 'district'
                  ? 'Directory lists only WSF District Minister roles. Use Add new member to invite someone new.'
                  : 'Directory lists only WSF Zonal Minister roles. Use Add new member to invite someone new.'}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2 border-t border-border bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button type="button" variant="outline" className="h-10 flex-1 sm:flex-none" onClick={handleClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              className="h-10 min-w-[8rem] flex-1 sm:flex-none"
              disabled={busy || !replacementUserId}
            >
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              Delete and assign
            </Button>
          </div>
        </form>
      </div>
    </div>
    </DashboardOverlayPortal>
  );
}
