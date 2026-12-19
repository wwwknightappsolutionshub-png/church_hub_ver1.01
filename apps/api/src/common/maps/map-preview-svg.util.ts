import type { MapPinCoordinates } from '@church-hub/shared-types';

const UK_BOUNDS = { minLat: 49.5, maxLat: 61, minLng: -11, maxLng: 2 };

export function buildMapPreviewSvg(
  pins: MapPinCoordinates[],
  width = 640,
  height = 360,
  maxPins = 120,
): string {
  const plot = pins.slice(0, maxPins);
  let { minLat, maxLat, minLng, maxLng } = UK_BOUNDS;

  if (plot.length > 0) {
    let pMinLat = plot[0].lat;
    let pMaxLat = plot[0].lat;
    let pMinLng = plot[0].lng;
    let pMaxLng = plot[0].lng;
    for (const p of plot) {
      pMinLat = Math.min(pMinLat, p.lat);
      pMaxLat = Math.max(pMaxLat, p.lat);
      pMinLng = Math.min(pMinLng, p.lng);
      pMaxLng = Math.max(pMaxLng, p.lng);
    }
    const padLat = Math.max((pMaxLat - pMinLat) * 0.12, 0.08);
    const padLng = Math.max((pMaxLng - pMinLng) * 0.12, 0.08);
    minLat = Math.max(UK_BOUNDS.minLat, pMinLat - padLat);
    maxLat = Math.min(UK_BOUNDS.maxLat, pMaxLat + padLat);
    minLng = Math.max(UK_BOUNDS.minLng, pMinLng - padLng);
    maxLng = Math.min(UK_BOUNDS.maxLng, pMaxLng + padLng);
  }

  const latSpan = maxLat - minLat || 1;
  const lngSpan = maxLng - minLng || 1;

  const dots = plot
    .map((p) => {
      const x = ((p.lng - minLng) / lngSpan) * (width - 24) + 12;
      const y = height - ((p.lat - minLat) / latSpan) * (height - 24) - 12;
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="#2563eb" opacity="0.85"/>`;
    })
    .join('');

  const extra =
    pins.length > maxPins
      ? `<text x="12" y="${height - 8}" font-size="11" fill="#64748b">+${pins.length - maxPins} more pins</text>`
      : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Map preview">
  <rect width="100%" height="100%" fill="#f8fafc"/>
  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" fill="none" stroke="#e2e8f0"/>
  ${dots}
  ${extra}
</svg>`;
}