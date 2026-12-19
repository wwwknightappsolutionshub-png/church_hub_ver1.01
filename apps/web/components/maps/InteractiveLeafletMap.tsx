'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  getLeafletBasemapOptions,
  getLeafletBasemapUrl,
  isCartoBasemapConfigured,
} from '@/components/maps/leaflet-tiles';
import { leafletInteractiveMapOptions } from '@/components/maps/leaflet-map-defaults';

export type LeafletMapPin = {
  id: string;
  lat: number;
  lng: number;
  popupHtml: string;
};

const defaultIcon = L.icon({
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

function pinsSignature(pins: LeafletMapPin[]): string {
  return pins.map((p) => `${p.id}:${p.lat}:${p.lng}`).join('|');
}

interface Props {
  pins: LeafletMapPin[];
  testId?: string;
  className?: string;
  initialZoom?: number;
  fitMaxZoom?: number;
}

export function InteractiveLeafletMap({
  pins,
  testId = 'leaflet-pin-map',
  className,
  initialZoom = 6,
  fitMaxZoom = 12,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinsSigRef = useRef<string>('');

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    if (!isCartoBasemapConfigured()) return;

    const basemapUrl = getLeafletBasemapUrl();
    const map = L.map(containerRef.current, {
      scrollWheelZoom: leafletInteractiveMapOptions.scrollWheelZoom,
      maxBounds: leafletInteractiveMapOptions.maxBounds,
      maxBoundsViscosity: leafletInteractiveMapOptions.maxBoundsViscosity,
      minZoom: leafletInteractiveMapOptions.minZoom,
      maxZoom: leafletInteractiveMapOptions.maxZoom,
    }).setView([54.5, -2.5], initialZoom);

    L.tileLayer(basemapUrl, getLeafletBasemapOptions()).addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [initialZoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const sig = pinsSignature(pins);
    if (sig === pinsSigRef.current) return;
    pinsSigRef.current = sig;

    map.eachLayer((layer) => {
      if (layer instanceof L.Marker) map.removeLayer(layer);
    });

    if (!pins.length) return;

    const bounds = L.latLngBounds([]);
    for (const pin of pins) {
      const marker = L.marker([pin.lat, pin.lng], { icon: defaultIcon }).addTo(map);
      marker.bindPopup(pin.popupHtml);
      bounds.extend([pin.lat, pin.lng]);
    }

    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: fitMaxZoom });
    }
  }, [pins, fitMaxZoom]);

  if (!isCartoBasemapConfigured()) {
    return (
      <div
        className={
          className ??
          'flex h-[min(70vh,520px)] items-center justify-center rounded-lg border border-border bg-muted/30 p-4 text-center text-sm text-muted-foreground'
        }
        data-testid={`${testId}-missing-key`}
      >
        Interactive map is unavailable: set <code className="text-xs">NEXT_PUBLIC_CARTO_BASEMAP_API_KEY</code>{' '}
        and rebuild the web app.
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={className ?? 'h-[min(70vh,520px)] w-full rounded-lg border border-border'}
      data-testid={testId}
    />
  );
}