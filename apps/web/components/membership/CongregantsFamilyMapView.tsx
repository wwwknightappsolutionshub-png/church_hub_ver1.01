'use client';

import dynamic from 'next/dynamic';
import { Loader2, MapPin } from 'lucide-react';
import type { MembershipFamilyMapDto } from '@church-hub/shared-types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { MapPreviewImage } from '@/components/maps/MapPreviewImage';
import { useMapData } from '@/lib/hooks/use-map-data';
import { mapQueryKeys } from '@/lib/map-query-keys';

const FamilyMapCanvas = dynamic(
  () => import('@/components/membership/FamilyMapCanvas').then((m) => m.FamilyMapCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[min(70vh,520px)] items-center justify-center rounded-lg border border-border bg-muted/30">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    ),
  },
);

export function CongregantsFamilyMapView() {
  const { data, dataLoading, dataError, refetchData, revision: revisionDto } = useMapData<MembershipFamilyMapDto>({
    revisionKey: mapQueryKeys.familyRevision(),
    dataKey: mapQueryKeys.familyData,
    revisionUrl: '/membership/family-map/revision',
    dataUrl: '/membership/family-map',
  });

  const pins = data?.pins ?? [];

  return (
    <div className="space-y-4" data-testid="congregants-family-map">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">Family Map</h2>
        <p className="text-sm text-muted-foreground">
          Household locations pinned from post codes on active family records.
        </p>
      </div>

      <Card className="border-slate-200/80 dark:border-slate-800">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <MapPin className="h-4 w-4" />
              Membership map
            </CardTitle>
            <CardDescription>
              Add a post code on each family record to appear on the map.
            </CardDescription>
          </div>
          {!dataLoading && data ? (
            <div className="flex gap-2 sm:justify-end">
              <Badge variant="secondary">{pins.length} pinned</Badge>
              {data.skipped > 0 ? (
                <Badge variant="outline">{data.skipped} without coordinates</Badge>
              ) : null}
            </div>
          ) : null}
        </CardHeader>
        <CardContent>
          {dataLoading ? (
            <div className="flex h-[min(70vh,520px)] items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : dataError ? (
            <div className="py-12 text-center text-sm">
              <p className="text-destructive">Could not load family map data.</p>
              <button
                type="button"
                className="mt-3 font-semibold text-primary underline"
                onClick={() => void refetchData()}
              >
                Retry
              </button>
            </div>
          ) : pins.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              No families with a post code yet. Edit a family and add a post code to see pins here.
            </p>
          ) : (
            <FamilyMapCanvas
              pins={pins}
              previewSlot={
                <MapPreviewImage
                  previewUrl="/membership/family-map/preview"
                  revision={revisionDto?.revision}
                  testId="family-map-preview"
                />
              }
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}