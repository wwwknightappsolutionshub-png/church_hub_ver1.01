'use client';

import { useEffect } from 'react';
import { handleTabStripWheel } from '@/lib/tab-strip-wheel-chain';

/**
 * Forwards vertical trackpad/wheel over horizontal tab strips to #main-content
 * (and scrolls vertical tab strips in-place). Mounted once on the dashboard shell.
 */
export function TabStripWheelChain({ mainContentId = 'main-content' }: { mainContentId?: string }) {
  useEffect(() => {
    const root = document.getElementById(mainContentId);
    if (!root) return;

    const onWheel = (event: WheelEvent) => {
      handleTabStripWheel(event, mainContentId);
    };

    root.addEventListener('wheel', onWheel, { passive: false, capture: true });
    return () => root.removeEventListener('wheel', onWheel, { capture: true } as AddEventListenerOptions);
  }, [mainContentId]);

  return null;
}