const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Calendar date `YYYY-MM-DD` in a church IANA timezone. */
export function todayDateOnlyInTimeZone(timeZone: string): string {
  const tz = timeZone?.trim() || 'UTC';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }
}

/** Parse `YYYY-MM-DD` and store as stable UTC noon anchor for uniqueness. */
export function parseChopMeetingDate(dateOnly: string): Date {
  const trimmed = dateOnly.trim();
  if (!DATE_ONLY.test(trimmed)) {
    throw new Error('Invalid date');
  }
  const d = new Date(`${trimmed}T12:00:00.000Z`);
  if (Number.isNaN(d.getTime())) {
    throw new Error('Invalid date');
  }
  return d;
}

export function formatChopMeetingDateOnly(meetingDate: Date): string {
  return meetingDate.toISOString().slice(0, 10);
}

export function addDaysToDateOnly(dateOnly: string, deltaDays: number): string {
  const d = parseChopMeetingDate(dateOnly);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return formatChopMeetingDateOnly(d);
}

/** Lexicographic compare works for ISO `YYYY-MM-DD` strings. */
export function isDateOnlyInInclusiveRange(dateOnly: string, min: string, max: string): boolean {
  return dateOnly >= min && dateOnly <= max;
}