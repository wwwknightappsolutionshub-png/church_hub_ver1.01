import { BadRequestException } from '@nestjs/common';
import { assertRollCallMeetingDateWindow } from './cell-meeting-date.util';

describe('assertRollCallMeetingDateWindow', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('rejects future Saturdays', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-11T12:00:00'));
    expect(() => assertRollCallMeetingDateWindow('2026-12-12')).toThrow(BadRequestException);
  });

  it('allows within 7 days', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-11T12:00:00'));
    expect(assertRollCallMeetingDateWindow('2026-12-05').toISOString()).toContain('2026-12-05');
  });

  it('rejects more than 7 days behind', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-11T12:00:00'));
    expect(() => assertRollCallMeetingDateWindow('2026-11-28')).toThrow(
      /far behind than allowed/,
    );
  });
});