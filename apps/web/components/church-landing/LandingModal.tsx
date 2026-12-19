'use client';

import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  DashboardOverlayPortal,
  dashboardOverlaySheetClassName,
  dashboardSheetPanelClassName,
  DASHBOARD_OVERLAY_SCROLL_CN,
} from '@/components/ui/dashboard-overlay-portal';

export function LandingModal({
  open,
  onClose,
  title,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <DashboardOverlayPortal open={open} lockScroll>
      <div className={dashboardOverlaySheetClassName('bg-slate-900/55 sm:pb-[max(1rem,env(safe-area-inset-bottom))]')}>
        <button
          type="button"
          className="absolute inset-0 backdrop-blur-sm"
          aria-label="Close dialog"
          onClick={onClose}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="landing-modal-title"
          className={cn(
            dashboardSheetPanelClassName(
              'relative z-10 max-w-lg border border-border bg-card shadow-2xl sm:max-w-xl sm:rounded-2xl',
            ),
            'max-h-[min(92dvh,720px)]',
            className,
          )}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3 sm:px-5 sm:py-4">
            <h2 id="landing-modal-title" className="font-heading pr-8 text-lg font-bold">
              {title}
            </h2>
            <Button
              type="button"
              variant="ghost"
              className="absolute right-2 top-2 h-11 w-11 touch-manipulation sm:right-3 sm:top-3"
              onClick={onClose}
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
          <div className={cn('px-4 py-4 sm:px-5 sm:py-5', DASHBOARD_OVERLAY_SCROLL_CN)}>{children}</div>
        </div>
      </div>
    </DashboardOverlayPortal>
  );
}