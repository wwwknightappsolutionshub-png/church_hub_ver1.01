'use client';

import { UserPlus, X } from 'lucide-react';
import { useOfflineSync } from '@/lib/hooks/use-offline-sync';
import { OutreachCaptureForm } from '@/components/outreach/OutreachCaptureForm';
import { Button } from '@/components/ui/button';
import {
  DashboardOverlayPortal,
  dashboardOverlaySheetClassName,
  dashboardSheetPanelClassName,
  DASHBOARD_OVERLAY_SCROLL_CN,
} from '@/components/ui/dashboard-overlay-portal';
import { cn } from '@/lib/utils';

interface FollowUpNewLeadSheetProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

/** Fresh Contact uses the same Field Capture form and Outreach DB path. */
export function FollowUpNewLeadSheet({ open, onClose, onSuccess }: FollowUpNewLeadSheetProps) {
  const { online } = useOfflineSync();

  return (
    <DashboardOverlayPortal open={open} lockScroll>
    <div className={dashboardOverlaySheetClassName()}>
      <button
        type="button"
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
        aria-label="Close"
        onClick={onClose}
      />
      <div
        className={dashboardSheetPanelClassName(
          'relative z-10 max-w-lg border border-border bg-card shadow-2xl max-h-[min(92dvh,44rem)]',
        )}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <p className="font-heading text-lg font-bold text-foreground">Add New Contact</p>
              <p className="text-xs text-muted-foreground">
                Capture a new guest or lead for follow-up
              </p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-5 w-5" />
          </Button>
        </div>
        <div className={cn('min-h-0 flex-1 overflow-y-auto p-5', DASHBOARD_OVERLAY_SCROLL_CN)}>
          <OutreachCaptureForm
            online={online}
            onSuccess={() => {
              onSuccess();
              onClose();
            }}
          />
        </div>
      </div>
    </div>
    </DashboardOverlayPortal>
  );
}
