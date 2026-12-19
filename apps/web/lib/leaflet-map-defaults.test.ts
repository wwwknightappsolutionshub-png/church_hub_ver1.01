import { describe, expect, it } from 'vitest';
import {
  UK_MAP_MAX_ZOOM,
  UK_MAP_MIN_ZOOM,
  leafletInteractiveMapOptions,
} from '@/components/maps/leaflet-map-defaults';

describe('leaflet UK map caps', () => {
  it('restricts zoom and disables scroll wheel zoom', () => {
    expect(leafletInteractiveMapOptions.scrollWheelZoom).toBe(false);
    expect(leafletInteractiveMapOptions.minZoom).toBe(UK_MAP_MIN_ZOOM);
    expect(leafletInteractiveMapOptions.maxZoom).toBe(UK_MAP_MAX_ZOOM);
    expect(leafletInteractiveMapOptions.maxBoundsViscosity).toBe(1);
    expect(leafletInteractiveMapOptions.maxBounds).toEqual([
      [49.5, -11],
      [61, 2],
    ]);
  });
});