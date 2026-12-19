import type { LatLngBoundsExpression, MapOptions, TileLayerOptions } from 'leaflet';

/** Great Britain + NI — keeps panning from loading world tiles. */
export const UK_MAP_BOUNDS: LatLngBoundsExpression = [
  [49.5, -11],
  [61, 2],
];

export const UK_MAP_MIN_ZOOM = 5;
export const UK_MAP_MAX_ZOOM = 14;

export const leafletInteractiveMapOptions: Pick<
  MapOptions,
  'maxBounds' | 'maxBoundsViscosity' | 'minZoom' | 'maxZoom' | 'scrollWheelZoom'
> = {
  maxBounds: UK_MAP_BOUNDS,
  maxBoundsViscosity: 1,
  minZoom: UK_MAP_MIN_ZOOM,
  maxZoom: UK_MAP_MAX_ZOOM,
  scrollWheelZoom: false,
};

export const leafletTileLayerSaveOptions: Pick<
  TileLayerOptions,
  'minZoom' | 'maxZoom' | 'keepBuffer' | 'updateWhenZooming' | 'updateWhenIdle'
> = {
  minZoom: UK_MAP_MIN_ZOOM,
  maxZoom: UK_MAP_MAX_ZOOM,
  keepBuffer: 1,
  updateWhenZooming: false,
  updateWhenIdle: true,
};