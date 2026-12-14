'use client';

import type { FamilyMapPinDto } from '@church-hub/shared-types';
import { LeafletPinMap, type LeafletMapPin } from '@/components/maps/LeafletPinMap';

interface Props {
  pins: FamilyMapPinDto[];
}

export function FamilyMapCanvas({ pins }: Props) {
  const mapPins: LeafletMapPin[] = pins.map((pin) => {
    const popupHtml = [
      `<strong>${pin.name}</strong>`,
      pin.address,
      [pin.city, pin.zip].filter(Boolean).join(', '),
      pin.memberCount ? `${pin.memberCount} member(s)` : null,
    ]
      .filter(Boolean)
      .join('<br/>');
    return { id: pin.id, lat: pin.lat, lng: pin.lng, popupHtml };
  });

  return <LeafletPinMap pins={mapPins} testId="family-map-canvas" />;
}
