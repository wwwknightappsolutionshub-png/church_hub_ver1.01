'use client';

import Link from 'next/link';
import type { OutreachMapPointDto } from '@church-hub/shared-types';
import { useOutreachRange } from '@/components/outreach/use-outreach-range';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { MapPanel } from '@/components/maps/MapPanel';
import type { LeafletMapPin } from '@/components/maps/InteractiveLeafletMap';
import { MapPreviewImage } from '@/components/maps/MapPreviewImage';
import { useMapData } from '@/lib/hooks/use-map-data';
import { mapQueryKeys } from '@/lib/map-query-keys';

function toPins(points: OutreachMapPointDto[]): LeafletMapPin[] {
  return points.map((p) => {
    const label = `${p.firstName} ${p.lastName ?? ''}`.trim();
    const link = p.followUpId
      ? `<a href="/dashboard/establishment?followUpId=${encodeURIComponent(p.followUpId)}">Open Establishment</a>`
      : '';
    const popupHtml = `<strong>${label}</strong><br/>${p.capturedAt.slice(0, 10)}<br/>${link}`;
    return {
      id: p.id,
      lat: p.latitude,
      lng: p.longitude,
      popupHtml,
    };
  });
}

export function OutreachMapPanel({
  campaignId,
  dateFrom,
  dateTo,
}: {
  campaignId: string;
  dateFrom: string;
  dateTo: string;
}) {
  const { from, to } = useOutreachRange(dateFrom, dateTo);
  const params = new URLSearchParams({ from, to });
  if (campaignId) params.set('campaignId', campaignId);
  const qs = params.toString();

  const { data, dataLoading, dataError, refetchData, revision: revisionDto } = useMapData<OutreachMapPointDto[]>({
    revisionKey: mapQueryKeys.outreachRevision(from, to, campaignId),
    dataKey: (revision) => mapQueryKeys.outreachData(from, to, campaignId, revision),
    revisionUrl: `/outreach/map-points/revision?${qs}`,
    dataUrl: `/outreach/map-points?${qs}`,
  });

  const pins = toPins(data ?? []);

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Territory map</CardTitle>
        <CardDescription>Geo-tagged captures (leaders).</CardDescription>
      </CardHeader>
      <CardContent>
        <MapPanel
          pins={pins}
          isLoading={dataLoading}
          error={dataError}
          onRetry={() => void refetchData()}
          emptyMessage="No geo-tagged captures in this range."
          testId="outreach-map"
          compact
          previewSlot={
            pins.length > 0 ? (
              <MapPreviewImage
                previewUrl={`/outreach/map-points/preview?${qs}`}
                revision={revisionDto?.revision}
                compact
                testId="outreach-map-preview"
              />
            ) : null
          }
        />
        {pins.length > 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">
            {pins.length} point(s) —{' '}
            <Link href="/dashboard/establishment" className="text-primary hover:underline">
              Establishment
            </Link>
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}