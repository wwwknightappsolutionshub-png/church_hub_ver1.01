import {
  endOfQuarterUtc,
  endOfWeekUtc,
  startOfQuarterUtc,
  startOfWeekUtc,
} from './cell-report-period.util';

describe('cell-report-period.util', () => {
  it('normalizes Monday week start', () => {
    const wed = new Date('2026-12-16T15:00:00.000Z');
    const start = startOfWeekUtc(wed);
    expect(start.toISOString().slice(0, 10)).toBe('2026-12-14');
    expect(endOfWeekUtc(start).getTime()).toBeGreaterThan(start.getTime());
  });

  it('normalizes calendar quarter', () => {
    const start = startOfQuarterUtc('2026-05-10');
    expect(start.getUTCMonth()).toBe(3);
    expect(endOfQuarterUtc(start).getUTCMonth()).toBe(6);
  });
});