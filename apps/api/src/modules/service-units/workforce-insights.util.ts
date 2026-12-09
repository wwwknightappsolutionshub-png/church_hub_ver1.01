import { WORKFORCE_OVERSIGHT_UNIT_NAME } from '@church-hub/shared-types';
import { londonDateKey } from './workforce-oversight.util';

export type WorkforceInsight = {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
};

export type AttendanceRollupRow = {
  serviceUnitId: string;
  unitName: string;
  serviceDate: string;
  present: number;
  absent: number;
};

export function isWorkforceOversightUnitName(name: string): boolean {
  return name === WORKFORCE_OVERSIGHT_UNIT_NAME || name === 'Workforce' || name === 'Elders Team';
}

export function buildAttendanceTrend(rows: AttendanceRollupRow[]): Array<{ date: string; present: number; absent: number }> {
  const byDate = new Map<string, { present: number; absent: number }>();
  for (const row of rows) {
    const current = byDate.get(row.serviceDate) ?? { present: 0, absent: 0 };
    current.present += row.present;
    current.absent += row.absent;
    byDate.set(row.serviceDate, current);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, totals]) => ({ date, ...totals }));
}

export function buildWorkforceInsights(input: {
  attendance: AttendanceRollupRow[];
  monthlyReports: Array<{ serviceUnitId: string; unitName: string; month: string; sent: number }>;
  units: Array<{ id: string; name: string }>;
  now?: Date;
}): WorkforceInsight[] {
  const insights: WorkforceInsight[] = [];
  const now = input.now ?? new Date();
  const currentMonth = londonDateKey(now).slice(0, 7);

  const trend = buildAttendanceTrend(input.attendance);
  const dates = [...new Set(input.attendance.map((row) => row.serviceDate))].sort();
  if (dates.length >= 2) {
    const last = dates.at(-1)!;
    const prev = dates.at(-2)!;
    const sumFor = (day: string) =>
      input.attendance
        .filter((row) => row.serviceDate === day)
        .reduce((acc, row) => ({ present: acc.present + row.present, absent: acc.absent + row.absent }), {
          present: 0,
          absent: 0,
        });
    const lastTotals = sumFor(last);
    const prevTotals = sumFor(prev);
    const prevAbsent = Math.max(1, prevTotals.absent);
    const absentChange = ((lastTotals.absent - prevTotals.absent) / prevAbsent) * 100;
    if (absentChange >= 20) {
      insights.push({
        id: 'absent-spike-wow',
        severity: 'warning',
        title: 'Absent count rose week over week',
        detail: `Across reporting units, absences were ${Math.round(absentChange)}% higher on ${last} than ${prev}.`,
      });
    }
    const lastDenom = lastTotals.present + lastTotals.absent;
    if (lastDenom > 0 && lastTotals.present / lastDenom < 0.5) {
      insights.push({
        id: 'low-attendance-last-sunday',
        severity: 'critical',
        title: 'Latest Sunday attendance below 50%',
        detail: `On ${last}, present members were ${lastTotals.present} of ${lastDenom} recorded.`,
      });
    }
  }

  if (trend.length >= 2) {
    const recent = trend.slice(-4);
    const avgPresent = recent.reduce((sum, row) => sum + row.present, 0) / recent.length;
    insights.push({
      id: 'projection-next-sunday',
      severity: 'info',
      title: 'Estimated next Sunday present (rolling average)',
      detail: `Based on the last ${recent.length} Sundays, expect about ${Math.round(avgPresent)} present members. Estimate only.`,
    });
  }

  const reportedThisMonth = new Set(
    input.monthlyReports.filter((row) => row.month === currentMonth && row.sent > 0).map((row) => row.serviceUnitId),
  );
  const missingReports = input.units.filter((unit) => !reportedThisMonth.has(unit.id));
  if (missingReports.length > 0 && missingReports.length <= 5) {
    insights.push({
      id: 'missing-monthly-reports',
      severity: 'warning',
      title: 'Units without a meeting report this month',
      detail: missingReports.map((unit) => unit.name).join(', '),
    });
  } else if (missingReports.length > 5) {
    insights.push({
      id: 'missing-monthly-reports',
      severity: 'warning',
      title: 'Several units lack meeting reports this month',
      detail: `${missingReports.length} units have not submitted a report for ${currentMonth}.`,
    });
  }

  return insights;
}