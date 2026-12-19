import { buildMapPreviewSvg } from './map-preview-svg.util';

describe('buildMapPreviewSvg', () => {
  it('renders circles for pins', () => {
    const svg = buildMapPreviewSvg([
      { lat: 51.5, lng: -0.1 },
      { lat: 52.0, lng: -1.0 },
    ]);
    expect(svg).toContain('<circle');
    expect(svg).toContain('viewBox="0 0 640 360"');
    expect(svg).not.toContain('openstreetmap');
  });

  it('caps pin count in preview', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ lat: 51 + i * 0.001, lng: -0.1 }));
    const svg = buildMapPreviewSvg(many, 400, 200, 50);
    expect(svg).toContain('+150 more pins');
  });
});