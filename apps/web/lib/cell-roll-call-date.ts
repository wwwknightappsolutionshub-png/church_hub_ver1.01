import { toLocalCalendarIso } from '@/lib/cell-calendar-date';

export type RollCallDateIssue = 'future' | 'too_far_past';

const dayMs = 24 * 60 * 60 * 1000;

function calendarDayFromIso(iso: string): number {
  const d = new Date(`${iso.trim().slice(0, 10)}T12:00:00`);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

function calendarDay(date: Date): number {
  return calendarDayFromIso(toLocalCalendarIso(date));
}

/** Saturday-only roll call dates; future blocked; past limited to 7 calendar days. */
export function inspectRollCallMeetingDate(isoDate: string): RollCallDateIssue | null {
  const trimmed = isoDate.trim().slice(0, 10);
  if (!trimmed) return null;
  const selected = new Date(`${trimmed}T12:00:00`);
  if (Number.isNaN(selected.getTime())) return null;

  const today = new Date();
  const selectedDay = calendarDay(selected);
  const todayDay = calendarDay(today);

  if (selectedDay > todayDay) return 'future';

  const daysBehind = Math.floor((todayDay - selectedDay) / dayMs);
  if (daysBehind > 7) return 'too_far_past';

  return null;
}