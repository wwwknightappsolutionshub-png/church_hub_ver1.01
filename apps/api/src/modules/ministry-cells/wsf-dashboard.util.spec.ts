import { dueSaturdayKey, saturdayReportState } from './wsf-dashboard.util';

describe('WSF Saturday report', () => {
  it('stays quiet before 21:00 London on Saturday', () => {
    const before = new Date('2026-08-01T19:30:00.000Z');
    expect(dueSaturdayKey(before)).toBeNull();
    expect(saturdayReportState(before, [])).toBe('waiting');
  });

  it('is pending after 21:00 until a weekly report is submitted', () => {
    const after = new Date('2026-08-01T20:10:00.000Z');
    expect(dueSaturdayKey(after)).toBe('2026-08-01');
    expect(saturdayReportState(after, [])).toBe('pending');
    expect(saturdayReportState(after, [new Date('2026-08-01T20:30:00.000Z')])).toBe('submitted');
  });

  it('still asks on Sunday when Saturday was missed', () => {
    const sunday = new Date('2026-08-02T11:00:00.000Z');
    expect(dueSaturdayKey(sunday)).toBe('2026-08-01');
    expect(saturdayReportState(sunday, [])).toBe('pending');
    expect(saturdayReportState(sunday, [new Date('2026-08-02T09:00:00.000Z')])).toBe('submitted');
  });
});