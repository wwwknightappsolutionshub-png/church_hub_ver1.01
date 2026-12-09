import {
  addDaysToDateOnly,
  formatChopMeetingDateOnly,
  isDateOnlyInInclusiveRange,
  parseChopMeetingDate,
  todayDateOnlyInTimeZone,
} from './church-chop-date';

describe('church-chop-date', () => {
  it('parses YYYY-MM-DD to stable UTC noon', () => {
    const d = parseChopMeetingDate('2026-03-08');
    expect(d.toISOString()).toBe('2026-03-08T12:00:00.000Z');
    expect(formatChopMeetingDateOnly(d)).toBe('2026-03-08');
  });

  it('rejects invalid date strings', () => {
    expect(() => parseChopMeetingDate('03/08/2026')).toThrow();
  });

  it('formats today in timezone', () => {
    const today = todayDateOnlyInTimeZone('UTC');
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('addDaysToDateOnly shifts calendar days', () => {
    expect(addDaysToDateOnly('2026-03-08', 1)).toBe('2026-03-09');
    expect(isDateOnlyInInclusiveRange('2026-03-08', '2026-03-01', '2026-03-10')).toBe(true);
  });
});