/** Monday-start week boundary (matches ministry cells attendance). */
export function startOfWeekUtc(input: Date | string): Date {
  const d = new Date(input);
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

export function endOfWeekUtc(weekStart: Date): Date {
  const end = new Date(weekStart);
  end.setUTCDate(end.getUTCDate() + 7);
  return end;
}

export function startOfQuarterUtc(input: Date | string): Date {
  const d = new Date(input);
  const month = d.getUTCMonth();
  const qMonth = Math.floor(month / 3) * 3;
  return new Date(Date.UTC(d.getUTCFullYear(), qMonth, 1, 0, 0, 0, 0));
}

export function endOfQuarterUtc(quarterStart: Date): Date {
  const end = new Date(quarterStart);
  end.setUTCMonth(end.getUTCMonth() + 3);
  return end;
}

export function parsePeriodStart(raw: string): Date {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    throw new Error('Invalid periodStart');
  }
  return d;
}