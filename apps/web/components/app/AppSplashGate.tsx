'use client';

import { useEffect, useState } from 'react';
import { AppSplash } from '@/components/app/AppSplash';
import { consumeSkipDashboardSplash } from '@/lib/dashboard-splash';
import { cn } from '@/lib/utils';

const MIN_SPLASH_MS = 1400;
/** Must match AppSplash exit transition (`duration-500`). */
const SPLASH_EXIT_MS = 500;

type SplashPhase = 'splash' | 'exit' | 'done';

interface AppSplashGateProps {
  children: React.ReactNode;
}

export function AppSplashGate({ children }: AppSplashGateProps) {
  const [phase, setPhase] = useState<SplashPhase>('splash');

  useEffect(() => {
    if (consumeSkipDashboardSplash()) {
      setPhase('done');
      return;
    }
    const start = Date.now();
    const waitMs = Math.max(0, MIN_SPLASH_MS - (Date.now() - start));
    const exitTimer = window.setTimeout(() => setPhase('exit'), waitMs);
    const doneTimer = window.setTimeout(() => setPhase('done'), waitMs + SPLASH_EXIT_MS);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  return (
    <>
      {phase !== 'done' ? <AppSplash exiting={phase === 'exit'} /> : null}
      <div
        className={cn(
          phase === 'done'
            ? 'opacity-100 transition-opacity duration-300'
            : 'pointer-events-none invisible opacity-0',
        )}
        aria-hidden={phase !== 'done'}
      >
        {children}
      </div>
    </>
  );
}
