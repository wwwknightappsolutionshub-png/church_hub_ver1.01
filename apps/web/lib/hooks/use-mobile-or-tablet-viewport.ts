'use client';

import { useEffect, useState } from 'react';
import { useMediaQuery } from '@/lib/hooks/use-media-query';

export type MobileOrTabletViewport = {
  /** Touch phone/tablet layout at max-width 1024px (install-gate policy). */
  isMobileTablet: boolean;
  /** Narrow viewport only — used before touch detection is ready to avoid layout flash. */
  isNarrow: boolean;
  ready: boolean;
};

/** Matches install-gate policy: touch device at max-width 1024px. */
export function useMobileOrTabletViewport(): MobileOrTabletViewport {
  const { matches: narrow, ready: narrowReady } = useMediaQuery('(max-width: 1024px)');
  const { matches: coarse, ready: coarseReady } = useMediaQuery('(pointer: coarse)');
  const [touchPoints, setTouchPoints] = useState(false);

  useEffect(() => {
    setTouchPoints(typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  }, []);

  const ready = narrowReady && coarseReady;
  const isMobileTablet = ready && narrow && (coarse || touchPoints);

  return { isMobileTablet, isNarrow: narrowReady && narrow, ready };
}