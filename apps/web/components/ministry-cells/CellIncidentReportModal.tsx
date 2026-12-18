'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  CELL_INCIDENT_PRIORITIES,
  SubmitCellIncidentSchema,
  type CellIncidentKind,
} from '@church-hub/shared-types';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

const PRIORITY_LABELS: Record<(typeof CELL_INCIDENT_PRIORITIES)[number], string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  CRITICAL: 'Critical',
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchId: string;
  onSubmitted?: () => void;
};

export function CellIncidentReportModal({ open, onOpenChange, branchId, onSubmitted }: Props) {
  const [step, setStep] = useState<'pick' | 'form'>('pick');
  const [kind, setKind] = useState<CellIncidentKind | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<(typeof CELL_INCIDENT_PRIORITIES)[number]>('MEDIUM');
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setStep('pick');
    setKind(null);
    setTitle('');
    setDescription('');
    setPriority('MEDIUM');
  };

  const close = () => {
    onOpenChange(false);
    reset();
  };

  const pickKind = (next: CellIncidentKind) => {
    setKind(next);
    setStep('form');
  };

  const submit = async () => {
    if (!kind) return;
    const payload = {
      kind,
      title: title.trim(),
      description: description.trim(),
      ...(kind === 'WELFARE' ? { severity: priority } : {}),
    };
    const parsed = SubmitCellIncidentSchema.safeParse(payload);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Check the form');
      return;
    }
    setBusy(true);
    try {
      await api.post(`/ministry-cells/branches/${branchId}/incidents`, parsed.data);
      toast.success(kind === 'WELFARE' ? 'Welfare request sent' : 'Event reported');
      onSubmitted?.();
      close();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not send report'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="max-w-md" data-testid="cell-incident-report-modal">
        <DialogHeader>
          <DialogTitle>
            {step === 'pick' ? 'Report to leadership' : kind === 'WELFARE' ? 'Welfare need' : 'Event report'}
          </DialogTitle>
          <DialogDescription>
            {step === 'pick'
              ? 'Choose what you are reporting. Welfare requests include a priority for pastoral follow-up.'
              : kind === 'WELFARE'
                ? 'Describe the need. Leadership will review your request.'
                : 'Share what happened in your cell. No priority level is needed for events.'}
          </DialogDescription>
        </DialogHeader>

        {step === 'pick' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              className={cn(
                'rounded-xl border border-border p-4 text-left transition hover:border-primary hover:bg-muted/40',
              )}
              onClick={() => pickKind('EVENT')}
            >
              <p className="font-medium">An Event</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Meetings, outreach, milestones, or general cell updates.
              </p>
            </button>
            <button
              type="button"
              className={cn(
                'rounded-xl border border-border p-4 text-left transition hover:border-primary hover:bg-muted/40',
              )}
              onClick={() => pickKind('WELFARE')}
            >
              <p className="font-medium">A Welfare Need</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Pastoral or practical support that needs leadership attention.
              </p>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="cell-incident-title">Title</Label>
              <Input
                id="cell-incident-title"
                value={title}
                maxLength={160}
                disabled={busy}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cell-incident-body">Description</Label>
              <textarea
                id="cell-incident-body"
                className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={description}
                maxLength={4000}
                disabled={busy}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            {kind === 'WELFARE' ? (
              <div className="space-y-1">
                <Label htmlFor="cell-incident-priority">Priority</Label>
                <select
                  id="cell-incident-priority"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={priority}
                  disabled={busy}
                  onChange={(e) =>
                    setPriority(e.target.value as (typeof CELL_INCIDENT_PRIORITIES)[number])
                  }
                >
                  {CELL_INCIDENT_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div className="flex flex-wrap justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setStep('pick')}
              >
                Back
              </Button>
              <Button type="button" disabled={busy} onClick={() => void submit()}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {kind === 'WELFARE' ? 'Request' : 'Submit'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}