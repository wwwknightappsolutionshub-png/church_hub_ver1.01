import { describe, expect, it, vi } from 'vitest';
import { inspectRollCallMeetingDate } from './cell-roll-call-date';

describe('inspectRollCallMeetingDate', () => {
  it('flags future dates', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T12:00:00'));
    expect(inspectRollCallMeetingDate('2026-12-12')).toBe('future');
    vi.useRealTimers();
  });

  it('allows within 7 days', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T12:00:00'));
    expect(inspectRollCallMeetingDate('2026-12-05')).toBe(null);
    vi.useRealTimers();
  });

  it('flags more than 7 days behind', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T12:00:00'));
    expect(inspectRollCallMeetingDate('2026-11-28')).toBe('too_far_past');
    vi.useRealTimers();
  });
});