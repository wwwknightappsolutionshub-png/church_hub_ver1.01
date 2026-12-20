'use client';

import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DASHBOARD_STACKED_MODAL_Z } from '@/components/ui/dashboard-overlay-portal';
import { ResponsiveDashboardModal } from '@/components/ui/responsive-dashboard-modal';
import { STAGE_LABELS, STAGE_SHORT } from '@/lib/follow-up';

export interface ProgressFormValues {
  whatWasDone: string;
  whatNext: string;
  dueAt: string;
  discontinueJourney: boolean;
}

interface ProgressStageDialogProps {
  open: boolean;
  contactName: string;
  nextStage: string;
  /** Resolved pipeline label; falls back to static STAGE_SHORT/LABELS. */
  nextStageLabel?: string;
  submitting?: boolean;
  onClose: () => void;
  onSubmit: (values: ProgressFormValues) => void | Promise<void>;
}

export function ProgressStageDialog({
  open,
  contactName,
  nextStage,
  nextStageLabel,
  submitting,
  onClose,
  onSubmit,
}: ProgressStageDialogProps) {
  const [whatWasDone, setWhatWasDone] = useState('');
  const [whatNext, setWhatNext] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [discontinueJourney, setDiscontinueJourney] = useState(false);

  useEffect(() => {
    if (open) {
      setWhatWasDone('');
      setWhatNext('');
      setDueAt('');
      setDiscontinueJourney(false);
    }
  }, [open]);

  if (!open) return null;

  const stageLabel =
    nextStageLabel ?? STAGE_SHORT[nextStage] ?? STAGE_LABELS[nextStage] ?? nextStage;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit({ whatWasDone, whatNext, dueAt, discontinueJourney });
  };

  return (
    <ResponsiveDashboardModal
      open={open}
      onClose={onClose}
      overlayClassName={DASHBOARD_STACKED_MODAL_Z}
      panelClassName="max-w-md overflow-y-auto bg-card p-5"
      aria-labelledby="progress-stage-title"
    >
      <div>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="progress-stage-title" className="font-heading text-lg font-bold">
              Membership Journey Trails
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {contactName} → {stageLabel}
            </p>
          </div>
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form className="space-y-4" onSubmit={(e) => void handleSubmit(e)}>
          <div className="space-y-1.5">
            <Label htmlFor="what-was-done">What was done</Label>
            <textarea
              id="what-was-done"
              className="flex min-h-[88px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              placeholder="Describe the contact / action taken…"
              value={whatWasDone}
              onChange={(e) => setWhatWasDone(e.target.value)}
              required
            />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={discontinueJourney}
              onChange={(e) => setDiscontinueJourney(e.target.checked)}
            />
            <span>Discontinue Journey</span>
          </label>
          <div className="space-y-1.5">
            <Label htmlFor="what-next">What should be done next</Label>
            <textarea
              id="what-next"
              className="flex min-h-[88px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              placeholder="Next follow-up action…"
              value={whatNext}
              onChange={(e) => setWhatNext(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="when-due">When it should be done</Label>
            <Input
              id="when-due"
              type="date"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              required
            />
          </div>
          <div className="flex gap-2 pt-1">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" className="flex-1" disabled={submitting}>
              {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Submit
            </Button>
          </div>
        </form>
      </div>
    </ResponsiveDashboardModal>
  );
}
