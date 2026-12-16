import type { TileLayerOptions } from 'leaflet';
import { leafletTileLayerSaveOptions } from '@/components/maps/leaflet-map-defaults';

const cartoKey = process.env.NEXT_PUBLIC_CARTO_BASEMAP_API_KEY?.trim() ?? '';

export function isCartoBasemapConfigured(): boolean {
  return cartoKey.length > 0;
}

const CARTO_STYLE = process.env.NEXT_PUBLIC_CARTO_BASEMAP_STYLE?.trim() || 'voyager';

/**
 * CARTO raster basemaps (API key required). Do not use tile.openstreetmap.org in production SaaS.
 * @see https://carto.com/basemaps/
 */
export function getLeafletBasemapUrl(): string {
  if (!cartoKey) {
    return '';
  }
  return `https://{s}.basemaps.cartocdn.com/rastertiles/${CARTO_STYLE}/{z}/{x}/{y}.png?key=${encodeURIComponent(cartoKey)}`;
}

export const LEAFLET_BASEMAP_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/">CARTO</a>';

export function getLeafletBasemapOptions(): TileLayerOptions {
  return {
    attribution: LEAFLET_BASEMAP_ATTRIBUTION,
    subdomains: 'abcd',
    detectRetina: false,
    ...leafletTileLayerSaveOptions,
  };
}

/** @deprecated Use getLeafletBasemapUrl() — empty when key missing */
export const LEAFLET_BASEMAP_URL = getLeafletBasemapUrl();

/** @deprecated Use getLeafletBasemapOptions() */
export const leafletBasemapOptions = getLeafletBasemapOptions();