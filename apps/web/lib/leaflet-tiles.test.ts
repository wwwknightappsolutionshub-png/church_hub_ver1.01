import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Phase 1 — CARTO basemap config (no OSM volunteer tiles).
 */
describe('leaflet basemap (CARTO)', () => {
  const env = { ...process.env };

  afterEach(() => {
    process.env = { ...env };
    vi.resetModules();
  });

  it('returns empty URL when CARTO key is missing', async () => {
    process.env.NEXT_PUBLIC_CARTO_BASEMAP_API_KEY = '';
    const { getLeafletBasemapUrl, isCartoBasemapConfigured } = await import(
      '@/components/maps/leaflet-tiles'
    );
    expect(isCartoBasemapConfigured()).toBe(false);
    expect(getLeafletBasemapUrl()).toBe('');
    expect(getLeafletBasemapUrl()).not.toContain('openstreetmap.org');
  });

  it('builds CARTO CDN URL with key and voyager style', async () => {
    process.env.NEXT_PUBLIC_CARTO_BASEMAP_API_KEY = 'test-carto-key';
    process.env.NEXT_PUBLIC_CARTO_BASEMAP_STYLE = 'voyager';
    vi.resetModules();
    const { getLeafletBasemapUrl, isCartoBasemapConfigured, getLeafletBasemapOptions } =
      await import('@/components/maps/leaflet-tiles');
    expect(isCartoBasemapConfigured()).toBe(true);
    const url = getLeafletBasemapUrl();
    expect(url).toContain('basemaps.cartocdn.com/rastertiles/voyager');
    expect(url).toContain('key=test-carto-key');
    expect(url).not.toContain('openstreetmap.org');
    const opts = getLeafletBasemapOptions();
    expect(opts.detectRetina).toBe(false);
    expect(opts.maxZoom).toBe(14);
    expect(opts.keepBuffer).toBe(1);
    expect(opts.updateWhenZooming).toBe(false);
  });
});