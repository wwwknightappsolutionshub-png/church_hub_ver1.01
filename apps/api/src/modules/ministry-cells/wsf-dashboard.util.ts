import { londonDateParts } from '../notifications/report-digest.util';

/** Saturday the current London clock is checking, once 21:00 has passed. */
export function dueSaturdayKey(now = new Date()): string | null {
  const parts = londonDateParts(now);
  const index = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  if (index < 0) return null;
  if (parts.weekday === 'Sat' && parts.hour < 21) return null;
  const daysBack = parts.weekday === 'Sat' ? 0 : index + 1;
  const [year, month, day] = parts.dateKey.split('-').map(Number);
  const cursor = new Date(Date.UTC(year, month - 1, day));
  cursor.setUTCDate(cursor.getUTCDate() - daysBack);
  return cursor.toISOString().slice(0, 10);
}

export function saturdayReportState(
  now: Date,
  submittedAt: Date[],
): 'waiting' | 'pending' | 'submitted' {
  const due = dueSaturdayKey(now);
  if (!due) return 'waiting';
  const today = londonDateParts(now).dateKey;
  const sent = submittedAt.some((value) => {
    const key = londonDateParts(value).dateKey;
    return key >= due && key <= today;
  });
  return sent ? 'submitted' : 'pending';
}
