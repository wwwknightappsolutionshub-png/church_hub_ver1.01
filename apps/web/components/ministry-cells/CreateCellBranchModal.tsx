'use client';

import { useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { CreateCellBranchSchema } from '@church-hub/shared-types';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  DashboardOverlayPortal,
  dashboardModalPanelClassName,
  dashboardOverlayCenterClassName,
} from '@/components/ui/dashboard-overlay-portal';

export function CreateCellBranchModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
}) {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [postcode, setPostcode] = useState('');
  const [busy, setBusy] = useState(false);

  const handleClose = () => {
    setName('');
    setLocation('');
    setPostcode('');
    onClose();
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const parsed = CreateCellBranchSchema.safeParse({
      name,
      location: location.trim() || undefined,
      postcode,
    });
    if (!parsed.success) {
      toast.error(parsed.error.errors[0]?.message || 'Check cell details');
      return;
    }
    setBusy(true);
    try {
      await api.post('/ministry-cells/branches', parsed.data);
      toast.success('Cell created — assign a minister when ready');
      handleClose();
      onCreated?.();
    } catch (err: unknown) {
      toast.error(apiErrorMessage(err, 'Failed to create cell'));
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
        aria-labelledby="create-cell-branch-title"
        data-testid="create-cell-branch-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div>
            <h2 id="create-cell-branch-title" className="text-base font-semibold">
              Add new cell
            </h2>
            <p className="text-xs text-muted-foreground">
              Create a cell shell (location + postcode). Assign a minister separately.
            </p>
          </div>
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label="Close" onClick={handleClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={submit}>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            <div className="space-y-1">
              <Label htmlFor="cell-branch-name">Cell name</Label>
              <Input
                id="cell-branch-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Bethel"
                required
                autoFocus
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cell-branch-area">Area / location</Label>
              <Input
                id="cell-branch-area"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Harrow"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cell-branch-postcode">Postcode</Label>
              <Input
                id="cell-branch-postcode"
                value={postcode}
                onChange={(e) => setPostcode(e.target.value)}
                placeholder="HA3 7FQ"
                required
              />
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2 border-t border-border bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button type="submit" className="h-10 min-w-[8rem] flex-1 sm:flex-none" disabled={busy}>
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Plus className="mr-1.5 h-4 w-4 shrink-0" />}
              Create cell
            </Button>
            <Button type="button" variant="ghost" className="h-10" onClick={handleClose}>
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </div>
    </DashboardOverlayPortal>
  );
}