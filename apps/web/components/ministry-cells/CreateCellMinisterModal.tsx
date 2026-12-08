'use client';

import { useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { BranchLeaderSelect } from '@/components/ministry-cells/BranchLeaderSelect';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { Label } from '@/components/ui/label';

type UnassignedBranch = {
  id: string;
  name: string;
  location: string | null;
  postcode: string | null;
  provinceName: string | null;
};

export function CreateCellMinisterModal({
  open,
  onClose,
  onCreated,
  leaderSelectEnabled = true,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
  leaderSelectEnabled?: boolean;
}) {
  const [branchId, setBranchId] = useState('');
  const [leaderUserId, setLeaderUserId] = useState('');
  const [busy, setBusy] = useState(false);

  const { data: branches = [], isLoading: branchesLoading } = useApiQuery<UnassignedBranch[]>(
    ['ministry-cells', 'unassigned-branches'],
    '/ministry-cells/branches/unassigned',
    { enabled: open },
  );

  if (!open) return null;

  const handleClose = () => {
    setBranchId('');
    setLeaderUserId('');
    onClose();
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!branchId) {
      toast.error('Select an unassigned cell');
      return;
    }
    if (!leaderUserId) {
      toast.error('Select a cell minister');
      return;
    }
    setBusy(true);
    try {
      await api.patch(`/ministry-cells/branches/${branchId}/assign-minister`, {
        leaderUserId,
      });
      toast.success('Cell minister assigned');
      handleClose();
      onCreated?.();
    } catch (err: unknown) {
      toast.error(apiErrorMessage(err, 'Failed to assign cell minister'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      onClick={handleClose}
    >
      <div
        className="flex max-h-[min(94vh,36rem)] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-background shadow-xl sm:rounded-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-cell-minister-title"
        data-testid="add-cell-minister-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div>
            <h2 id="add-cell-minister-title" className="text-base font-semibold">
              Assign cell minister
            </h2>
            <p className="text-xs text-muted-foreground">
              Choose a cell shell from setup, then assign the minister (one cell per minister).
            </p>
          </div>
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label="Close" onClick={handleClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" onSubmit={submit}>
          <div className="space-y-1">
            <Label htmlFor="cell-min-branch">Unassigned cell</Label>
            {branchesLoading ? (
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            ) : branches.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No unassigned cells. Create cell branches in Ministry/Cells setup first.
              </p>
            ) : (
              <FormSelect
                id="cell-min-branch"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                <option value="">Select cell</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                    {b.postcode ? ` · ${b.postcode}` : ''}
                  </option>
                ))}
              </FormSelect>
            )}
          </div>
          <BranchLeaderSelect
            id="cell-minister-leader"
            label="Cell minister"
            value={leaderUserId}
            onChange={setLeaderUserId}
            enabled={leaderSelectEnabled}
          />
          <div className="flex flex-wrap gap-2 border-t border-border pt-3">
            <Button
              type="submit"
              className="h-10 flex-1 sm:flex-none"
              disabled={busy || !branches.length}
            >
              {busy ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Plus className="mr-1.5 h-4 w-4 shrink-0" />
              )}
              Assign cell minister
            </Button>
            <Button type="button" variant="ghost" className="h-10" onClick={handleClose}>
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}