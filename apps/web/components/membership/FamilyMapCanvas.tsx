'use client';

import type { FamilyMapPinDto } from '@church-hub/shared-types';
import { MapPanel } from '@/components/maps/MapPanel';
import type { LeafletMapPin } from '@/components/maps/InteractiveLeafletMap';

export function FamilyMapCanvas({
  pins,
  previewSlot,
}: {
  pins: FamilyMapPinDto[];
  previewSlot?: React.ReactNode;
}) {
  const mapPins: LeafletMapPin[] = pins.map((pin) => {
    const addressLine = [pin.address, pin.city, pin.zip].filter(Boolean).join(', ');
    const lines = [
      `<strong>${pin.name}</strong>`,
      addressLine,
      pin.memberCount ? `${pin.memberCount} member(s)` : null,
    ]
      .filter(Boolean)
      .join('<br/>');
    return { id: pin.id, lat: pin.lat, lng: pin.lng, popupHtml: lines };
  });

  return <MapPanel pins={mapPins} testId="family-map" previewSlot={previewSlot} />;
}