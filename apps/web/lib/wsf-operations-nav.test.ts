import { describe, expect, it } from 'vitest';
import {
  buildWsfOperationsNav,
  isWsfNavItemActive,
  isWsfOperationsNavPath,
  ministryCellsHref,
} from './wsf-operations-nav';

describe('wsf-operations-nav', () => {
  it('marks ministry cells tab links active from query', () => {
    const map = buildWsfOperationsNav();
    const mapItem = map.find((i) => i.label === 'Cell map')!;
    expect(
      isWsfNavItemActive(mapItem, '/dashboard/ministry-cells', 'map'),
    ).toBe(true);
    expect(
      isWsfNavItemActive(mapItem, '/dashboard/ministry-cells', 'branches'),
    ).toBe(false);
  });

  it('recognizes WSF operations routes for sidebar persistence', () => {
    expect(isWsfOperationsNavPath('/dashboard/outreach')).toBe(true);
    expect(isWsfOperationsNavPath('/dashboard/wsf/calendar')).toBe(true);
    expect(isWsfOperationsNavPath('/dashboard/lounge')).toBe(false);
  });

  it('builds deep links for ministry cells tabs', () => {
    expect(ministryCellsHref('analytics')).toBe('/dashboard/ministry-cells?tab=analytics');
  });
});