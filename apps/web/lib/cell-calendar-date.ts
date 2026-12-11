/** Local calendar YYYY-MM-DD (avoids UTC drift from `toISOString().slice(0, 10)`). */
export function toLocalCalendarIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Most recent Saturday on or before today (local calendar). */
export function nearestSaturdayLocalIso(reference = new Date()): string {
  const d = new Date(reference);
  const day = d.getDay();
  const diff = day === 6 ? 0 : day === 0 ? -1 : -(day + 1);
  d.setDate(d.getDate() + diff);
  return toLocalCalendarIso(d);
}