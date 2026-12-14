import type { TileLayerOptions } from 'leaflet';

/**
 * Production basemap (not tile.openstreetmap.org — blocked for most SaaS traffic).
 * CARTO Voyager: OSM data, CDN-friendly tile policy.
 * @see https://wiki.openstreetmap.org/wiki/Tile_usage_policy
 */
export const LEAFLET_BASEMAP_URL =
  'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

export const LEAFLET_BASEMAP_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions/">CARTO</a>';

export const leafletBasemapOptions: TileLayerOptions = {
  attribution: LEAFLET_BASEMAP_ATTRIBUTION,
  subdomains: 'abcd',
  maxZoom: 20,
};