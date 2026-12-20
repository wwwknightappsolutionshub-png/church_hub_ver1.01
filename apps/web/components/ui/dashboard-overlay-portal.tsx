'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

/** Above {@link MobileTabBar} (`z-50`) when portaled to `document.body`. */
export const DASHBOARD_OVERLAY_Z = 'z-[200]';
/** Right-side detail drawers (e.g. Establishment contact panel). */
export const DASHBOARD_DRAWER_Z = 'z-[210]';
/** Center modals opened from inside a drawer (must sit above {@link DASHBOARD_DRAWER_Z}). */
export const DASHBOARD_STACKED_MODAL_Z = 'z-[220]';

export function useClientMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  return mounted;
}

export function useBodyScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [locked]);
}

export function DashboardOverlayPortal({
  open,
  children,
  lockScroll = true,
}: {
  open: boolean;
  children: ReactNode;
  lockScroll?: boolean;
}) {
  const mounted = useClientMounted();
  useBodyScrollLock(open && lockScroll);
  if (!open || !mounted) return null;
  return createPortal(children, document.body);
}

export function dashboardOverlayCenterClassName(className?: string) {
  return cn(
    'fixed inset-0 flex items-center justify-center bg-black/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4',
    DASHBOARD_OVERLAY_Z,
    className,
  );
}

export function dashboardOverlaySheetClassName(className?: string) {
  return cn(
    'fixed inset-0 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4',
    DASHBOARD_OVERLAY_Z,
    className,
  );
}

export function dashboardSheetPanelClassName(className?: string) {
  return cn(
    'flex w-full min-h-0 flex-col overflow-hidden rounded-t-2xl bg-background shadow-xl sm:rounded-2xl',
    'max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-0.5rem))]',
    className,
  );
}

export function dashboardModalPanelClassName(className?: string) {
  return cn(
    'flex w-full min-h-0 max-w-lg flex-col overflow-hidden rounded-2xl bg-background shadow-xl',
    'max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-0.5rem))]',
    className,
  );
}

export const DASHBOARD_OVERLAY_SCROLL_CN =
  'min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(1.25rem,env(safe-area-inset-bottom))]';