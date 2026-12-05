export function londonDateKey(value: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value);
}

export function isLondonSunday(value: Date): boolean {
  const weekday = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    weekday: 'short',
  }).format(value);
  return weekday === 'Sun';
}

export function sundaysBetween(from: Date, to: Date): string[] {
  const keys: string[] = [];
  const cursor = new Date(from);
  cursor.setUTCHours(12, 0, 0, 0);
  const end = new Date(to);
  end.setUTCHours(12, 0, 0, 0);
  while (cursor <= end) {
    if (isLondonSunday(cursor)) keys.push(londonDateKey(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return keys;
}

export type RollCallRow = {
  serviceUnitId: string;
  serviceDate: Date;
  present: boolean;
};

export function buildSundayRollCall(input: {
  units: Array<{ id: string; name: string }>;
  records: RollCallRow[];
  from: Date;
  to: Date;
}): Array<{
  serviceUnitId: string;
  unitName: string;
  serviceDate: string;
  present: number;
  absent: number;
}> {
  const sundays = new Set(sundaysBetween(input.from, input.to));
  const counts = new Map<string, { present: number; absent: number }>();
  for (const record of input.records) {
    if (!isLondonSunday(record.serviceDate)) continue;
    const day = londonDateKey(record.serviceDate);
    if (!sundays.has(day)) continue;
    const key = `${record.serviceUnitId}|${day}`;
    const row = counts.get(key) ?? { present: 0, absent: 0 };
    if (record.present) row.present += 1;
    else row.absent += 1;
    counts.set(key, row);
  }
  const rows = [];
  for (const unit of input.units) {
    for (const day of sundays) {
      const count = counts.get(`${unit.id}|${day}`) ?? { present: 0, absent: 0 };
      rows.push({
        serviceUnitId: unit.id,
        unitName: unit.name,
        serviceDate: day,
        present: count.present,
        absent: count.absent,
      });
    }
  }
  return rows.sort((a, b) => a.serviceDate.localeCompare(b.serviceDate) || a.unitName.localeCompare(b.unitName));
}

export function buildMonthlyReportCounts(
  reports: Array<{ serviceUnitId: string; unitName: string; createdAt: Date }>,
): Array<{ serviceUnitId: string; unitName: string; month: string; sent: number }> {
  const counts = new Map<string, { serviceUnitId: string; unitName: string; month: string; sent: number }>();
  for (const report of reports) {
    const month = londonDateKey(report.createdAt).slice(0, 7);
    const key = `${report.serviceUnitId}|${month}`;
    const row = counts.get(key) ?? {
      serviceUnitId: report.serviceUnitId,
      unitName: report.unitName,
      month,
      sent: 0,
    };
    row.sent += 1;
    counts.set(key, row);
  }
  return [...counts.values()].sort((a, b) => a.month.localeCompare(b.month) || a.unitName.localeCompare(b.unitName));
}

export function buildUnitGrowth(input: {
  units: Array<{ id: string; name: string }>;
  joinedAt: Array<{ serviceUnitId: string; joinedAt: Date }>;
  from: Date;
  to: Date;
}): Array<{ serviceUnitId: string; unitName: string; membersAtStart: number; joined: number; membersAtEnd: number }> {
  return input.units
    .map((unit) => {
      const rows = input.joinedAt.filter((row) => row.serviceUnitId === unit.id);
      const membersAtStart = rows.filter((row) => row.joinedAt < input.from).length;
      const joined = rows.filter((row) => row.joinedAt >= input.from && row.joinedAt < input.to).length;
      return {
        serviceUnitId: unit.id,
        unitName: unit.name,
        membersAtStart,
        joined,
        membersAtEnd: membersAtStart + joined,
      };
    })
    .sort((a, b) => a.unitName.localeCompare(b.unitName));
}
