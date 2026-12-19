'use client';

import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import { Compass } from 'lucide-react';
import {
  MODULE_TOUR_TENANT_MODULE,
  MODULE_TOUR_VERSIONS,
  type ModuleTourId,
} from '@church-hub/shared-types';
import { api } from '@/lib/api';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { MODULE_TOUR_STEPS } from '@/lib/module-tour-steps';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type ProgressRow = { tourId: string; seenVersion: number; status: string };

export function ModuleTourButton({ tourId }: { tourId: ModuleTourId }) {
  const reduceMotion = useReducedMotion();
  const { enabledModules } = useModuleAccess();
  const version = MODULE_TOUR_VERSIONS[tourId];
  const tenantKey = MODULE_TOUR_TENANT_MODULE[tourId];
  const [running, setRunning] = useState(false);
  const queryClient = useQueryClient();

  const { data: progress } = useApiQuery<ProgressRow[]>(
    ['module-tour-progress'],
    '/module-tours/progress',
    { staleTime: 60_000 },
  );

  const row = progress?.find((p) => p.tourId === tourId);
  const tourUpdated = Boolean(row && row.seenVersion < version);

  if (tenantKey && enabledModules && enabledModules[tenantKey] === false) {
    return null;
  }

  const persist = async (status: 'completed' | 'dismissed') => {
    try {
      await api.put(`/module-tours/progress/${tourId}`, { status, version });
      await queryClient.invalidateQueries({ queryKey: ['module-tour-progress'] });
    } catch {
      /* non-blocking */
    }
  };

  const startTour = useCallback(async () => {
    if (running) return;
    setRunning(true);
    let reachedLastStep = false;
    try {
      const { driver } = await import('driver.js');
      const steps = MODULE_TOUR_STEPS[tourId].map((s) => ({
        element: s.element,
        popover: { title: s.title, description: s.description, side: 'bottom' as const },
      }));
      const drv = driver({
        animate: true,
        overlayColor: 'rgba(15, 23, 42, 0.72)',
        stagePadding: 10,
        stageRadius: 10,
        popoverClass: 'church-hub-module-tour-popover',
        showProgress: true,
        progressText: '{{current}} of {{total}}',
        steps,
        onHighlightStarted: (element, _step, { state }) => {
          element?.scrollIntoView({ block: 'center', behavior: 'smooth' });
          if (state.activeIndex === steps.length - 1) reachedLastStep = true;
        },
        onDestroyed: () => {
          void persist(reachedLastStep ? 'completed' : 'dismissed');
          setRunning(false);
        },
      });
      drv.drive();
    } catch {
      setRunning(false);
    }
  }, [running, tourId]);

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={running}
      className={cn(
        'relative gap-1.5 overflow-hidden border-amber-300/55 bg-amber-400/25 font-semibold text-amber-50',
        'shadow-md shadow-amber-500/25 backdrop-blur-sm hover:bg-amber-400/40 hover:text-white',
        tourUpdated && 'ring-2 ring-amber-200/70',
        !reduceMotion && tourUpdated && 'animate-pulse',
      )}
      onClick={() => void startTour()}
      data-tour="take-module-tour"
    >
      {!reduceMotion ? (
        <motion.span
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/15 to-transparent"
          animate={{ x: ['-120%', '120%'] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'linear', repeatDelay: 1.2 }}
          aria-hidden
        />
      ) : null}
      <motion.span
        animate={reduceMotion || running ? undefined : { rotate: [0, 12, -8, 0] }}
        transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' }}
        className="relative inline-flex"
      >
        <Compass className="h-4 w-4" aria-hidden />
      </motion.span>
      <span className="relative">
        {tourUpdated ? 'Tour updated — take a look' : 'Take a tour'}
      </span>
    </Button>
  );
}