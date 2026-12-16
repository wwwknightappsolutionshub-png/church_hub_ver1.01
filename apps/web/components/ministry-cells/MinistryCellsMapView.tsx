'use client';

import { MapPin } from 'lucide-react';
import type { MinistryCellMapDto } from '@church-hub/shared-types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { MapPanel } from '@/components/maps/MapPanel';
import type { LeafletMapPin } from '@/components/maps/InteractiveLeafletMap';
import { MapPreviewImage } from '@/components/maps/MapPreviewImage';
import { useMapData } from '@/lib/hooks/use-map-data';
import { mapQueryKeys } from '@/lib/map-query-keys';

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
  const { data, dataLoading, dataError, refetchData, revision: revisionDto } = useMapData<MinistryCellMapDto>({
    revisionKey: mapQueryKeys.cellRevision(),
    dataKey: mapQueryKeys.cellData,
    revisionUrl: '/ministry-cells/cell-map/revision',
    dataUrl: '/ministry-cells/cell-map',
  });

  const pins = toMapPins(data);
  const skipped = data?.skipped ?? revisionDto?.skipped;
  const mapRevision = revisionDto?.revision;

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
          {!dataLoading && (pins.length > 0 || (skipped ?? 0) > 0) ? (
            <div className="flex gap-2 sm:justify-end">
              <Badge variant="secondary">{pins.length} pinned</Badge>
              {skipped != null && skipped > 0 ? (
                <Badge variant="outline">{skipped} without coordinates</Badge>
              ) : null}
            </div>
          ) : null}
        </CardHeader>
        <CardContent>
          <MapPanel
            pins={pins}
            isLoading={dataLoading}
            error={dataError}
            onRetry={() => void refetchData()}
            emptyMessage="No cells with a valid postcode yet. Open a cell and add a UK postcode to see it on the map."
            testId="cell-map"
            previewSlot={
              pins.length > 0 ? (
                <MapPreviewImage
                  previewUrl="/ministry-cells/cell-map/preview"
                  revision={mapRevision}
                  testId="cell-map-preview"
                />
              ) : null
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}