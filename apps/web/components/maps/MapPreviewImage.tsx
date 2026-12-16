'use client';

import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { api } from '@/lib/api';

export type MapPreviewImageProps = {
  previewUrl: string;
  revision?: string;
  enabled?: boolean;
  compact?: boolean;
  testId?: string;
};

export function MapPreviewImage({
  previewUrl,
  revision,
  enabled = true,
  compact = false,
  testId = 'map-preview',
}: MapPreviewImageProps) {
  const heightClass = compact
    ? 'h-40 w-full rounded-md border border-border bg-muted/20 object-contain'
    : 'h-48 w-full rounded-lg border border-border bg-muted/20 object-contain sm:h-56';

  const previewQuery = useQuery({
    queryKey: ['map', 'preview', previewUrl, revision ?? 'pending'],
    queryFn: async () => {
      const { data } = await api.get<Blob>(previewUrl, { responseType: 'blob' });
      return URL.createObjectURL(data);
    },
    enabled: enabled && !!revision,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 24 * 60 * 60_000,
  });

  useEffect(() => {
    const objectUrl = previewQuery.data;
    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [previewQuery.data]);

  if (!enabled || !revision) {
    return null;
  }

  if (previewQuery.isLoading) {
    return (
      <div
        className={`flex items-center justify-center ${heightClass}`}
        data-testid={`${testId}-loading`}
      >
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (previewQuery.isError || !previewQuery.data) {
    return null;
  }

  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">Pin preview (no basemap tiles)</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={previewQuery.data}
        alt=""
        className={heightClass}
        data-testid={testId}
      />
    </div>
  );
}