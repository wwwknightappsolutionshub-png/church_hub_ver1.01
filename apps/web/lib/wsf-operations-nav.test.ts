import { describe, expect, it } from 'vitest';
import {
  buildOrgMinisterOperationsNav,
  buildWsfOperationsNav,
  isOrgMinisterNavPath,
  isWsfNavItemActive,
  isWsfOperationsNavPath,
  isZonalOnlyOrgMinister,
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

  it('omits Command Centre and All Cells for zonal-only org ministers', () => {
    expect(isZonalOnlyOrgMinister(['WSF_ZONAL_MINISTER'])).toBe(true);
    expect(isZonalOnlyOrgMinister(['WSF_ZONAL_MINISTER', 'WSF_DISTRICT_MINISTER'])).toBe(false);
    const nav = buildOrgMinisterOperationsNav(['WSF_ZONAL_MINISTER']);
    expect(nav.map((i) => i.label)).not.toContain('Command Centre');
    expect(nav.map((i) => i.label)).not.toContain('All Cells');
    expect(nav.map((i) => i.label)).toContain('Outreach');
  });

  it('keeps org minister nav on outreach without command centre path', () => {
    expect(isOrgMinisterNavPath('/dashboard/outreach')).toBe(true);
    expect(isOrgMinisterNavPath('/dashboard/wsf')).toBe(false);
    expect(isOrgMinisterNavPath('/dashboard/wsf/calendar')).toBe(true);
  });
});