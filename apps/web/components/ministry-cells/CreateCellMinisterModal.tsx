'use client';

import { useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { CreateCellBranchSchema } from '@church-hub/shared-types';
import { api } from '@/lib/api';
import { BranchLeaderSelect } from '@/components/ministry-cells/BranchLeaderSelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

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
  const [leaderUserId, setLeaderUserId] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleClose = () => {
    setLeaderUserId('');
    onClose();
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const parsed = CreateCellBranchSchema.safeParse({
      name: fd.get('name'),
      location: fd.get('location') || undefined,
      postcode: fd.get('postcode'),
      leaderUserId: leaderUserId || undefined,
    });
    if (!parsed.success) {
      toast.error(parsed.error.errors[0]?.message || 'Check the cell details');
      return;
    }
    if (!leaderUserId) {
      toast.error('Select a cell minister (leader)');
      return;
    }
    setBusy(true);
    try {
      await api.post('/ministry-cells/branches', parsed.data);
      toast.success('Cell minister assigned');
      handleClose();
      (e.target as HTMLFormElement).reset();
      onCreated?.();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })?.response?.data
          ?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || 'Failed to create cell');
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
              Add new Cell Minister
            </h2>
            <p className="text-xs text-muted-foreground">
              Create a cell branch and assign the minister who will lead it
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

        <form className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" onSubmit={submit}>
          <div className="space-y-1">
            <Label htmlFor="cell-min-name">Cell name</Label>
            <Input id="cell-min-name" name="name" className="h-10" required autoFocus />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cell-min-postcode">Postcode</Label>
            <Input
              id="cell-min-postcode"
              name="postcode"
              className="h-10"
              placeholder="N1 1AA"
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cell-min-location">Location</Label>
            <Input
              id="cell-min-location"
              name="location"
              className="h-10"
              placeholder="Area or address"
            />
          </div>
          <BranchLeaderSelect
            id="cell-minister-leader"
            label="Cell minister"
            value={leaderUserId}
            onChange={setLeaderUserId}
            enabled={leaderSelectEnabled}
          />
          <div className="flex flex-wrap gap-2 border-t border-border pt-3">
            <Button type="submit" className="h-10 flex-1 sm:flex-none" disabled={busy}>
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