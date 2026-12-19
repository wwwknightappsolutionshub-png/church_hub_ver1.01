'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { DASHBOARD_OVERLAY_Z } from '@/components/ui/dashboard-overlay-portal';

/** Matches main content bottom padding for {@link MobileTabBar} (z-50). */
export const MOBILE_TAB_BAR_INSET = 'calc(4.25rem + env(safe-area-inset-bottom))';

export const DASHBOARD_MODAL_OVERLAY_CN =
  `fixed inset-0 ${DASHBOARD_OVERLAY_Z} flex items-center justify-center bg-black/55 p-3 sm:p-4`;

export function dashboardModalPanelCn(...extra: Parameters<typeof cn>) {
  return cn(
    'flex max-h-[min(92dvh,calc(100dvh-1.5rem))] min-h-0 w-full flex-col overflow-hidden rounded-xl border border-border bg-background shadow-xl',
    ...extra,
  );
}

interface ResponsiveDashboardModalProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  panelClassName?: string;
  overlayClassName?: string;
  'aria-labelledby'?: string;
  'aria-label'?: string;
  testId?: string;
}

export function ResponsiveDashboardModal({
  open,
  onClose,
  children,
  panelClassName,
  overlayClassName,
  'aria-labelledby': ariaLabelledBy,
  'aria-label': ariaLabel,
  testId,
}: ResponsiveDashboardModalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      className={cn(DASHBOARD_MODAL_OVERLAY_CN, overlayClassName)}
      role="dialog"
      aria-modal
      aria-labelledby={ariaLabelledBy}
      aria-label={ariaLabel}
      data-testid={testId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={dashboardModalPanelCn(panelClassName)} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>,
    document.body,
  );
}