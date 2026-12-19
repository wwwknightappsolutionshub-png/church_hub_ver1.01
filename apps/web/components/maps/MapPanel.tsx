'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Loader2, Map } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { LeafletMapPin } from '@/components/maps/InteractiveLeafletMap';

const InteractiveLeafletMap = dynamic(
  () => import('@/components/maps/InteractiveLeafletMap').then((m) => m.InteractiveLeafletMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-64 items-center justify-center rounded-lg border border-border bg-muted/20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    ),
  },
);

export type MapPanelProps = {
  pins: LeafletMapPin[];
  pinCountLabel?: string;
  skippedLabel?: string | null;
  isLoading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  emptyMessage?: string;
  testId?: string;
  mapClassName?: string;
  /** Shorter map (e.g. outreach). */
  compact?: boolean;
  /** Optional slot above the show-map control (static preview in phase 3). */
  previewSlot?: React.ReactNode;
};

export function MapPanel({
  pins,
  pinCountLabel,
  skippedLabel,
  isLoading,
  error,
  onRetry,
  emptyMessage = 'No pins to display yet.',
  testId = 'map-panel',
  mapClassName,
  compact = false,
  previewSlot,
}: MapPanelProps) {
  const [interactiveOpen, setInteractiveOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center" data-testid={`${testId}-loading`}>
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-8 text-center text-sm" data-testid={`${testId}-error`}>
        <p className="text-destructive">Could not load map data.</p>
        {onRetry ? (
          <button
            type="button"
            className="mt-3 font-semibold text-primary underline"
            onClick={onRetry}
          >
            Retry
          </button>
        ) : null}
      </div>
    );
  }

  if (!pins.length) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground" data-testid={`${testId}-empty`}>
        {emptyMessage}
      </p>
    );
  }

  const heightClass = compact
    ? 'h-64 w-full rounded-md border border-border'
    : 'h-[min(70vh,520px)] w-full rounded-lg border border-border';

  return (
    <div className="space-y-3" data-testid={testId}>
      {(pinCountLabel || skippedLabel) && (
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          {pinCountLabel ? <span>{pinCountLabel}</span> : null}
          {skippedLabel ? <span>{skippedLabel}</span> : null}
        </div>
      )}

      {previewSlot}

      {!interactiveOpen ? (
        <ShowMapPrompt
          testId={`${testId}-show-interactive`}
          onOpen={() => setInteractiveOpen(true)}
        />
      ) : (
        <InteractiveLeafletMap
          pins={pins}
          testId={`${testId}-canvas`}
          className={mapClassName ?? heightClass}
          initialZoom={compact ? 8 : 6}
          fitMaxZoom={compact ? 13 : 12}
        />
      )}
    </div>
  );
}

function ShowMapPrompt({ onOpen, testId }: { onOpen: () => void; testId: string }) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-6 text-center">
      <p className="text-sm text-muted-foreground">
        Map preview saves basemap usage. Open the interactive map only when you need streets and zoom.
      </p>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="mt-3 gap-2"
        onClick={onOpen}
        data-testid={testId}
      >
        <Map className="h-4 w-4" />
        Show interactive map
      </Button>
    </div>
  );
}