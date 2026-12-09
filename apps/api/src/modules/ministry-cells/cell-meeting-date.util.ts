import { BadRequestException } from '@nestjs/common';

/** Cell / WSF meetings are held on Saturdays (local calendar date). */
export function parseCellMeetingDate(value: string): Date {
  const trimmed = value.trim();
  if (!trimmed) throw new BadRequestException('Meeting date is required');
  const d =
    trimmed.length === 10
      ? new Date(`${trimmed}T12:00:00`)
      : new Date(trimmed);
  if (Number.isNaN(d.getTime())) {
    throw new BadRequestException('Invalid meeting date');
  }
  return d;
}

export function isCellMeetingSaturday(date: Date): boolean {
  return date.getDay() === 6;
}

export function assertCellMeetingSaturday(value: string | Date): Date {
  const d = value instanceof Date ? value : parseCellMeetingDate(value);
  if (!isCellMeetingSaturday(d)) {
    throw new BadRequestException('Cell meetings and attendance must be recorded for a Saturday');
  }
  return d;
}

export function normalizeCellMeetingDateUtc(value: string | Date): Date {
  const d = value instanceof Date ? value : parseCellMeetingDate(value);
  assertCellMeetingSaturday(d);
  const iso = d.toISOString().slice(0, 10);
  return new Date(`${iso}T00:00:00.000Z`);
}