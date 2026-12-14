import type { TileLayerOptions } from 'leaflet';

/**
 * Browser-fetched OSM tiles. CARTO's public raster CDN now paints
 * "API KEY REQUIRED" into every tile unless a basemap key is set.
 * @see https://wiki.openstreetmap.org/wiki/Tile_usage_policy
 */
export const LEAFLET_BASEMAP_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

export const LEAFLET_BASEMAP_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export const leafletBasemapOptions: TileLayerOptions = {
  attribution: LEAFLET_BASEMAP_ATTRIBUTION,
  subdomains: 'abc',
  maxZoom: 19,
};