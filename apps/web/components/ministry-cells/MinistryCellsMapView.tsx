'use client';

import dynamic from 'next/dynamic';
import { Loader2, MapPin } from 'lucide-react';
import type { MinistryCellMapDto } from '@church-hub/shared-types';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import type { LeafletMapPin } from '@/components/maps/LeafletPinMap';

const LeafletPinMap = dynamic(
  () => import('@/components/maps/LeafletPinMap').then((m) => m.LeafletPinMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[min(70vh,520px)] items-center justify-center rounded-lg border border-border bg-muted/30">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    ),
  },
);

function toMapPins(data: MinistryCellMapDto | undefined): LeafletMapPin[] {
  if (!data?.pins?.length) return [];
  return data.pins.map((pin) => {
    const lines = [
      `<strong>${pin.name}</strong>`,
      pin.location,
      pin.postcode,
      pin.provinceName ? `Province: ${pin.provinceName}` : null,
      pin.leaderName ? `Leader: ${pin.leaderName}` : null,
      pin.memberCount ? `${pin.memberCount} member(s)` : null,
    ]
      .filter(Boolean)
      .join('<br/>');
    return { id: pin.id, lat: pin.lat, lng: pin.lng, popupHtml: lines };
  });
}

export function MinistryCellsMapView() {
  const { data, isLoading, error, refetch } = useApiQuery<MinistryCellMapDto>(
    ['ministry-cells-map'],
    '/ministry-cells/cell-map',
  );

  const pins = toMapPins(data);

  return (
    <div className="space-y-4" data-tour="cell-map-panel" data-testid="ministry-cells-map">
      <Card className="border-slate-200/80 dark:border-slate-800">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <MapPin className="h-4 w-4" />
              Cell map
            </CardTitle>
            <CardDescription>
              Cells pinned from UK postcodes on each branch. Add or edit a postcode on a cell to
              appear here.
            </CardDescription>
          </div>
          {!isLoading && data ? (
            <div className="flex gap-2 sm:justify-end">
              <Badge variant="secondary">{pins.length} pinned</Badge>
              {data.skipped > 0 ? (
                <Badge variant="outline">{data.skipped} without coordinates</Badge>
              ) : null}
            </div>
          ) : null}
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex h-[min(70vh,520px)] items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <div className="py-12 text-center text-sm">
              <p className="text-destructive">Could not load cell map data.</p>
              <button
                type="button"
                className="mt-3 font-semibold text-primary underline"
                onClick={() => refetch()}
              >
                Retry
              </button>
            </div>
          ) : pins.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              No cells with a valid postcode yet. Open a cell and add a UK postcode to see it on the
              map.
            </p>
          ) : (
            <LeafletPinMap pins={pins} testId="cell-map-canvas" />
          )}
        </CardContent>
      </Card>
    </div>
  );
}