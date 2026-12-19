'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AlertTriangle, Info, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isUuid } from '@/lib/security/uuid';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { AnalyticsPanel } from '@/components/membership/AnalyticsPanel';

type AttendanceRow = {
  serviceUnitId: string;
  unitName: string;
  serviceDate: string;
  present: number;
  absent: number;
};

type AttendancePayload = {
  units: Array<{ id: string; name: string }>;
  rows: AttendanceRow[];
  insights: WorkforceInsight[];
};

type ReportRow = {
  id: string;
  unitName: string;
  weekStart: string;
  body: string;
  emailedAt: string | null;
  createdAt: string;
};

type WorkforceInsight = {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
};

type Analytics = {
  sundayAttendance: Array<{ serviceUnitId: string; unitName: string; present: number; absent: number }>;
  monthlyReports: Array<{ serviceUnitId: string; unitName: string; month: string; sent: number }>;
  unitGrowth: Array<{
    serviceUnitId: string;
    unitName: string;
    membersAtStart: number;
    joined: number;
    membersAtEnd: number;
  }>;
  churchGrowth: {
    firstTimers: number;
    stages: Array<{ stage: string; label: string; count: number }>;
  };
  units: Array<{ id: string; name: string }>;
  attendanceTrend: Array<{ date: string; present: number; absent: number }>;
  insights: WorkforceInsight[];
};

type TemplateRow = {
  id: string;
  name: string;
  channel: string;
  subject: string | null;
  body: string;
};

const chartTick = { fontSize: 11, fontFamily: 'Anek Latin', fill: '#64748b' };
const gridStroke = '#e2e8f0';
const presentFill = 'hsl(var(--primary))';
const absentFill = 'hsl(var(--gold))';

function isoDate(value: Date) {
  return value.toISOString().slice(0, 10);
}

function defaultRange() {
  const to = new Date();
  const from = new Date(to.getTime() - 84 * 24 * 60 * 60 * 1000);
  return { from: isoDate(from), to: isoDate(to) };
}

function csvCell(value: string | number) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
  const blob = new Blob([lines], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function formatSundayLabel(dateKey: string) {
  const d = new Date(`${dateKey}T12:00:00.000Z`);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function attendanceTrendFromRows(rows: AttendanceRow[]) {
  const byDate = new Map<string, { present: number; absent: number }>();
  for (const row of rows) {
    const current = byDate.get(row.serviceDate) ?? { present: 0, absent: 0 };
    current.present += row.present;
    current.absent += row.absent;
    byDate.set(row.serviceDate, current);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, totals]) => ({ date, label: formatSundayLabel(date), ...totals }));
}

function rangeForMonths(months: number) {
  const to = new Date();
  const from = new Date(to.getTime());
  from.setMonth(from.getMonth() - months);
  return { from: isoDate(from), to: isoDate(to) };
}

function FilterBar({
  from,
  to,
  unitId,
  units,
  onFrom,
  onTo,
  onUnit,
  onExport,
  showUnit,
  showActions = true,
  unitFieldLabel = 'Unit',
  showMonthPresets = false,
  onApplyMonths,
}: {
  from: string;
  to: string;
  unitId: string;
  units: Array<{ id: string; name: string }>;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
  onUnit: (value: string) => void;
  onExport: () => void;
  showUnit: boolean;
  showActions?: boolean;
  unitFieldLabel?: string;
  showMonthPresets?: boolean;
  onApplyMonths?: (months: number) => void;
}) {
  return (
    <div className="mb-3 space-y-2 print:hidden">
      {showMonthPresets && onApplyMonths ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Quick month range">
          <span className="text-xs text-muted-foreground">Months:</span>
          {[3, 6, 12].map((m) => (
            <button
              key={m}
              type="button"
              className="rounded-md border bg-background px-2.5 py-1 text-xs font-medium hover:bg-muted"
              onClick={() => {
                const next = rangeForMonths(m);
                onFrom(next.from);
                onTo(next.to);
                onApplyMonths(m);
              }}
            >
              {m} mo
            </button>
          ))}
        </div>
      ) : null}
      <div className="grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap sm:gap-3">
      <label className="text-xs sm:text-sm">
        <span className="mb-0.5 block text-muted-foreground">From</span>
        <input className="w-full rounded-md border bg-background px-2 py-1.5 text-sm" type="date" value={from} onChange={(e) => onFrom(e.target.value)} />
      </label>
      <label className="text-xs sm:text-sm">
        <span className="mb-0.5 block text-muted-foreground">To</span>
        <input className="w-full rounded-md border bg-background px-2 py-1.5 text-sm" type="date" value={to} onChange={(e) => onTo(e.target.value)} />
      </label>
      {showUnit ? (
        <label className="col-span-2 text-xs sm:col-span-1 sm:text-sm">
          <span className="mb-0.5 block text-muted-foreground">{unitFieldLabel}</span>
          <select
            className="w-full min-w-0 rounded-md border bg-background px-2 py-1.5 text-sm sm:min-w-[10rem]"
            value={unitId}
            onChange={(e) => onUnit(e.target.value)}
          >
            <option value="">All units</option>
            {units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {showActions ? (
        <>
          <button type="button" className="hidden rounded-md border px-3 py-2 text-sm sm:inline" onClick={() => window.print()}>
            Print
          </button>
          <button type="button" className="col-span-2 rounded-md border px-2 py-1.5 text-xs sm:col-span-1 sm:px-3 sm:py-2 sm:text-sm" onClick={onExport}>
            Export CSV
          </button>
        </>
      ) : null}
      </div>
    </div>
  );
}

function InsightsList({ insights }: { insights: WorkforceInsight[] }) {
  if (insights.length === 0) return null;
  return (
    <div className="mb-6 space-y-2 print:hidden">
      {insights.map((insight) => (
        <div
          key={insight.id}
          className={`flex gap-3 rounded-lg border px-4 py-3 text-sm ${
            insight.severity === 'critical'
              ? 'border-red-200 bg-red-50 text-red-950 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-100'
              : insight.severity === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100'
                : 'border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-800 dark:bg-slate-900/40'
          }`}
        >
          {insight.severity === 'info' ? (
            <Info className="mt-0.5 h-4 w-4 shrink-0 opacity-70" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 opacity-80" />
          )}
          <div>
            <p className="font-medium">{insight.title}</p>
            <p className="mt-0.5 text-muted-foreground">{insight.detail}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function DataTable({
  headers,
  rows,
  mobileStack,
}: {
  headers: string[];
  rows: string[][];
  /** Wide tables: card list below `sm`, table from `sm` up (print uses cards + table visibility as rendered). */
  mobileStack?: boolean;
}) {
  const [scrollTop, setScrollTop] = useState(0);
  const rowHeight = 44;
  const view = 480;
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - 2);
  const count = Math.ceil(view / rowHeight) + 6;
  const visible = rows.slice(start, start + count);
  const tail = Math.max(0, rows.length - (start + visible.length));

  if (mobileStack) {
    return (
      <div className="w-full">
        <div className="max-h-[32rem] space-y-3 overflow-y-auto sm:hidden">
          {rows.length === 0 ? (
            <p className="rounded-xl border px-3 py-6 text-sm text-muted-foreground">Nothing in this range.</p>
          ) : (
            rows.map((row, rowIndex) => (
              <article key={rowIndex} className="rounded-xl border bg-card p-3 text-sm shadow-sm">
                <p className="mb-2 font-semibold text-foreground">{row[0] || '—'}</p>
                <dl className="space-y-2">
                  {headers.map((header, cellIndex) =>
                    cellIndex === 0 ? null : (
                      <div key={header}>
                        <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                          {header}
                        </dt>
                        <dd className="mt-0.5 whitespace-pre-wrap break-words text-foreground">{row[cellIndex] || '—'}</dd>
                      </div>
                    ),
                  )}
                </dl>
              </article>
            ))
          )}
        </div>
        <div
          className="hidden max-h-[32rem] w-full overflow-x-auto overflow-y-auto rounded-xl border sm:block"
          onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        >
          <table className="w-full min-w-full text-left text-sm sm:min-w-[40rem]">
            <thead className="sticky top-0 z-10 bg-muted">
              <tr>
                {headers.map((header) => (
                  <th key={header} className="px-3 py-2 font-medium">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td className="px-3 py-6 text-muted-foreground" colSpan={headers.length}>
                    Nothing in this range.
                  </td>
                </tr>
              ) : (
                <>
                  {start > 0 ? (
                    <tr aria-hidden>
                      <td colSpan={headers.length} style={{ height: start * rowHeight, padding: 0 }} />
                    </tr>
                  ) : null}
                  {visible.map((row, index) => (
                    <tr key={start + index} className="border-t">
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex} className="max-w-md truncate px-3 py-2 align-middle">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {tail > 0 ? (
                    <tr aria-hidden>
                      <td colSpan={headers.length} style={{ height: tail * rowHeight, padding: 0 }} />
                    </tr>
                  ) : null}
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div
      className="max-h-[32rem] w-full overflow-x-auto overflow-y-auto rounded-xl border"
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
    >
      <table className="w-full min-w-full text-left text-sm sm:min-w-[40rem]">
        <thead className="sticky top-0 z-10 bg-muted">
          <tr>
            {headers.map((header) => (
              <th key={header} className="px-3 py-2 font-medium">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="px-3 py-6 text-muted-foreground" colSpan={headers.length}>
                Nothing in this range.
              </td>
            </tr>
          ) : (
            <>
              {start > 0 ? (
                <tr aria-hidden>
                  <td colSpan={headers.length} style={{ height: start * rowHeight, padding: 0 }} />
                </tr>
              ) : null}
              {visible.map((row, index) => (
                <tr key={start + index} className="border-t">
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className="max-w-md truncate px-3 py-2 align-middle">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
              {tail > 0 ? (
                <tr aria-hidden>
                  <td colSpan={headers.length} style={{ height: tail * rowHeight, padding: 0 }} />
                </tr>
              ) : null}
            </>
          )}
        </tbody>
      </table>
    </div>
  );
}

function UnassignedLeaderNotice({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
      No service units are assigned for your reporting access yet. Ask your church admin or pastor to assign units under
      Settings → Workforce reporting.
    </div>
  );
}

function Status({ loading, error, empty }: { loading: boolean; error: boolean; empty?: boolean }) {
  if (loading) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;
  if (empty) {
    return (
      <div className="rounded-lg border border-border bg-muted/30 px-4 py-4 text-sm" role="status">
        <p className="font-medium text-foreground">No data for this range</p>
        <p className="mt-1 text-muted-foreground">
          Your workforce data may still be empty because no units have submitted the needed entries, or the date range
          selected has no data. Double-check the range or contact your church admin.
        </p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-4 text-sm" role="alert">
        <p className="font-medium text-foreground">This report could not be loaded.</p>
        <p className="mt-1 text-muted-foreground">
          Try again shortly. If this keeps happening, contact your church admin.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="w-full sm:w-auto"
            asChild
          >
            <Link href="/dashboard/service-unit-reporting">Service unit reporting</Link>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="hidden w-full sm:w-auto lg:inline-flex"
            asChild
          >
            <Link href="/dashboard/settings">Church settings</Link>
          </Button>
        </div>
      </div>
    );
  }
  return null;
}

function KpiStrip({ items }: { items: Array<{ label: string; value: string }> }) {
  return (
    <div className="mb-4 grid gap-3 sm:grid-cols-3">
      {items.map((item) => (
        <div key={item.label} className="rounded-lg border bg-card px-3 py-2 text-center shadow-sm">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{item.label}</p>
          <p className="text-lg font-semibold tabular-nums">{item.value}</p>
        </div>
      ))}
    </div>
  );
}

export function WorkforceReports({
  section,
  apiPrefix = 'workforce',
  narrowView,
}: {
  section: 'attendance' | 'meeting-reports' | 'analytics' | 'message-templates';
  apiPrefix?: 'workforce' | 'admin';
  narrowView?: 'rollup' | 'detail' | 'unit-growth' | 'church-growth';
}) {
  const { workforceReportingUnitIds, workforceLeaderUnitIds, isChurchStaff } = useModuleAccess();
  /** Church staff always use RBAC-gated /admin workforce routes; never leader-only /workforce as a bypass. */
  const usesAdminApi = isChurchStaff || apiPrefix === 'admin';
  const apiBase = usesAdminApi ? '/admin' : '/workforce';
  const mayFetchWorkforceReports = !usesAdminApi || isChurchStaff;
  const leaderUnassigned =
    !usesAdminApi &&
    workforceLeaderUnitIds.length > 0 &&
    workforceReportingUnitIds.length === 0;
  const initial = useMemo(defaultRange, []);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [unitId, setUnitId] = useState('');
  const scopedUnitId = unitId && isUuid(unitId) ? unitId : '';
  const unitQuery = scopedUnitId ? `&unitId=${encodeURIComponent(scopedUnitId)}` : '';
  const query = `from=${from}&to=${to}${unitQuery}`;

  const attendance = useApiQuery<AttendancePayload>(
    ['workforce-attendance', usesAdminApi ? 'admin' : 'workforce', from, to, scopedUnitId],
    `${apiBase}/workforce-attendance?${query}`,
    { enabled: section === 'attendance' && mayFetchWorkforceReports },
  );
  const reports = useApiQuery<{ units: Array<{ id: string; name: string }>; rows: ReportRow[] }>(
    ['workforce-reports', usesAdminApi ? 'admin' : 'workforce', from, to, scopedUnitId],
    `${apiBase}/workforce-meeting-reports?${query}`,
    { enabled: section === 'meeting-reports' && mayFetchWorkforceReports },
  );
  const analytics = useApiQuery<Analytics>(
    ['workforce-analytics', usesAdminApi ? 'admin' : 'workforce', from, to, scopedUnitId],
    `${apiBase}/workforce-analytics?${query}`,
    { enabled: section === 'analytics' && mayFetchWorkforceReports },
  );
  const templates = useApiQuery<TemplateRow[]>(
    ['workforce-templates'],
    '/workforce/message-templates',
    { enabled: section === 'message-templates' },
  );

  const printStyle = `
    @media print {
      body * { visibility: hidden; }
      #workforce-print, #workforce-print * { visibility: visible; }
      #workforce-print { position: absolute; left: 0; top: 0; width: 100%; }
    }
  `;

  const filterUnits = useMemo(() => {
    if (section === 'attendance') return attendance.data?.units ?? [];
    if (section === 'analytics') return analytics.data?.units ?? [];
    if (section === 'meeting-reports') return reports.data?.units ?? [];
    return [];
  }, [section, attendance.data?.units, analytics.data?.units, reports.data?.units]);

  if (section === 'attendance') {
    const rows = attendance.data?.rows ?? [];
    const tableRows = rows.map((row) => [row.unitName, row.serviceDate, String(row.present), String(row.absent)]);
    const trend = attendanceTrendFromRows(rows);
    const totalPresent = rows.reduce((sum, row) => sum + row.present, 0);
    const totalAbsent = rows.reduce((sum, row) => sum + row.absent, 0);
    const denom = totalPresent + totalAbsent;
    const showInsights = attendance.data?.insights ?? [];

    return (
      <div id="workforce-print">
        <style>{printStyle}</style>
        <FilterBar
          from={from}
          to={to}
          unitId={unitId}
          units={filterUnits}
          onFrom={setFrom}
          onTo={setTo}
          onUnit={setUnitId}
          showUnit
          unitFieldLabel={narrowView === 'detail' ? 'Service unit' : 'Unit'}
          showMonthPresets={narrowView === 'detail'}
          onApplyMonths={() => undefined}
          onExport={() => downloadCsv('sunday-attendance.csv', ['Unit', 'Sunday', 'Present', 'Absent'], tableRows)}
        />
        <Status
          loading={attendance.isLoading}
          error={Boolean(attendance.error)}
          empty={!attendance.isLoading && !attendance.error && rows.length === 0}
        />
        {!attendance.isLoading && !attendance.error && rows.length > 0 ? (
          <>
            <UnassignedLeaderNotice show={leaderUnassigned} />
            {narrowView === 'detail' ? (
              <AnalyticsPanel
                title="Aggregate attendance"
                subtitle="Filter by service unit and date range; use month shortcuts for a rolling window."
                accent="gold"
              >
                <div className="h-48 w-full">
                  {rows.length === 0 ? (
                    <p className="flex h-full items-center justify-center text-sm text-muted-foreground">No attendance in range.</p>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={[...rows.reduce<Map<string, { name: string; present: number }>>((acc, row) => {
                          const name = row.unitName.length > 12 ? `${row.unitName.slice(0, 10)}…` : row.unitName;
                          const cur = acc.get(row.serviceUnitId) ?? { name, present: 0 };
                          cur.present += row.present;
                          acc.set(row.serviceUnitId, cur);
                          return acc;
                        }, new Map()).values()]}
                      >
                        <CartesianGrid stroke={gridStroke} vertical={false} />
                        <XAxis dataKey="name" tick={chartTick} />
                        <YAxis tick={chartTick} width={28} />
                        <Tooltip contentStyle={{ fontFamily: 'Anek Latin', fontSize: 12 }} />
                        <Bar dataKey="present" fill={presentFill} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </AnalyticsPanel>
            ) : null}
            {narrowView !== 'detail' ? (
              <>
                <KpiStrip
                  items={[
                    { label: 'Present', value: totalPresent.toLocaleString() },
                    { label: 'Absent', value: totalAbsent.toLocaleString() },
                    { label: 'Attendance rate', value: denom ? `${Math.round((totalPresent / denom) * 100)}%` : '—' },
                  ]}
                />
                {Array.isArray(showInsights) && showInsights.length > 0 ? <InsightsList insights={showInsights} /> : null}
                <div className="grid gap-6 lg:grid-cols-2 lg:items-stretch">
                  <AnalyticsPanel title="Sunday roll call trend" subtitle="Present vs absent by service date" accent="primary">
                    <div className="h-64 w-full">
                      {trend.length === 0 ? (
                        <p className="flex h-full items-center justify-center text-sm text-muted-foreground">No attendance in range.</p>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                            <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="label" tick={chartTick} axisLine={false} tickLine={false} />
                            <YAxis tick={chartTick} axisLine={false} tickLine={false} width={32} />
                            <Tooltip contentStyle={{ fontFamily: 'Anek Latin', fontSize: 12 }} />
                            <Legend />
                            <Line type="monotone" dataKey="present" name="Present" stroke={presentFill} strokeWidth={2} dot={{ r: 2 }} />
                            <Line type="monotone" dataKey="absent" name="Absent" stroke={absentFill} strokeWidth={2} dot={{ r: 2 }} />
                          </LineChart>
                        </ResponsiveContainer>
                      )}
                    </div>
                  </AnalyticsPanel>
                  {narrowView === 'rollup' ? (
                    <AnalyticsPanel title="By unit (range total)" subtitle="Present" accent="gold">
                      <div className="h-64 w-full">
                        {rows.length === 0 ? (
                          <p className="flex h-full items-center justify-center text-sm text-muted-foreground">No unit data.</p>
                        ) : (
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={[...rows.reduce<Map<string, { name: string; present: number }>>((acc, row) => {
                                const name = row.unitName.length > 12 ? `${row.unitName.slice(0, 10)}…` : row.unitName;
                                const cur = acc.get(row.serviceUnitId) ?? { name, present: 0 };
                                cur.present += row.present;
                                acc.set(row.serviceUnitId, cur);
                                return acc;
                              }, new Map()).values()]}
                              layout="vertical"
                              margin={{ top: 4, right: 12, left: 4, bottom: 0 }}
                            >
                              <CartesianGrid stroke={gridStroke} horizontal={false} />
                              <XAxis type="number" tick={chartTick} axisLine={false} tickLine={false} />
                              <YAxis type="category" dataKey="name" tick={chartTick} width={72} axisLine={false} tickLine={false} />
                              <Tooltip contentStyle={{ fontFamily: 'Anek Latin', fontSize: 12 }} />
                              <Bar dataKey="present" fill={presentFill} radius={[0, 4, 4, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        )}
                      </div>
                    </AnalyticsPanel>
                  ) : null}
                </div>
                {narrowView === 'rollup' ? (
                  <DataTable
                    headers={['Unit', 'Present', 'Absent']}
                    rows={[...rows
                      .reduce<Map<string, { name: string; present: number; absent: number }>>((acc, row) => {
                        const cur = acc.get(row.serviceUnitId) ?? { name: row.unitName, present: 0, absent: 0 };
                        cur.present += row.present;
                        cur.absent += row.absent;
                        acc.set(row.serviceUnitId, cur);
                        return acc;
                      }, new Map())
                      .values()].map((row) => [row.name, String(row.present), String(row.absent)])}
                  />
                ) : null}
              </>
            ) : null}
            {narrowView !== 'rollup' ? (
              <div className={narrowView === 'detail' ? 'mt-4' : 'mt-6'}>
                {narrowView !== 'detail' ? <h2 className="mb-2 font-display text-lg">Detail</h2> : null}
                <DataTable headers={['Unit', 'Sunday', 'Present', 'Absent']} rows={tableRows} />
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    );
  }

  if (section === 'meeting-reports') {
    const reportRows = reports.data?.rows ?? [];
    const rows = reportRows.map((row) => [
      row.unitName,
      row.weekStart,
      row.emailedAt ? new Date(row.emailedAt).toLocaleString() : 'Saved',
      row.body,
    ]);
    const byUnit = reportRows.reduce<Record<string, number>>((acc, row) => {
      acc[row.unitName] = (acc[row.unitName] ?? 0) + 1;
      return acc;
    }, {});
    const chart = Object.entries(byUnit).map(([name, count]) => ({
      name: name.length > 12 ? `${name.slice(0, 10)}…` : name,
      count,
    }));
    return (
      <div id="workforce-print">
        <style>{printStyle}</style>
        <FilterBar
          from={from}
          to={to}
          unitId={unitId}
          units={filterUnits}
          onFrom={setFrom}
          onTo={setTo}
          onUnit={setUnitId}
          showUnit
          onExport={() => downloadCsv('meeting-reports.csv', ['Unit', 'Week', 'Sent', 'Report'], rows)}
        />
        <Status
          loading={reports.isLoading}
          error={Boolean(reports.error)}
          empty={!reports.isLoading && !reports.error && reportRows.length === 0}
        />
        {!reports.isLoading && !reports.error && reportRows.length > 0 ? (
          <>
            <UnassignedLeaderNotice show={leaderUnassigned} />
            <AnalyticsPanel title="Reports by unit" subtitle="Count in selected range" accent="gold">
              <div className="h-48 w-full">
                {chart.length === 0 ? (
                  <p className="flex h-full items-center justify-center text-sm text-muted-foreground">No reports in range.</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chart}>
                      <CartesianGrid stroke={gridStroke} vertical={false} />
                      <XAxis dataKey="name" tick={chartTick} />
                      <YAxis tick={chartTick} width={28} />
                      <Tooltip contentStyle={{ fontFamily: 'Anek Latin', fontSize: 12 }} />
                      <Bar dataKey="count" fill={presentFill} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </AnalyticsPanel>
            <div className="mt-6">
              <DataTable mobileStack headers={['Unit', 'Week', 'Sent', 'Report']} rows={rows} />
            </div>
          </>
        ) : null}
      </div>
    );
  }

  if (section === 'analytics') {
    const data = analytics.data;
    const sunday = (data?.sundayAttendance ?? []).map((row) => [row.unitName, String(row.present), String(row.absent)]);
    const monthly = (data?.monthlyReports ?? []).map((row) => [row.unitName, row.month, String(row.sent)]);
    const growth = (data?.unitGrowth ?? []).map((row) => [
      row.unitName,
      String(row.membersAtStart),
      String(row.joined),
      String(row.membersAtEnd),
    ]);
    const stages = [
      ['First timers', String(data?.churchGrowth?.firstTimers ?? 0)],
      ...(data?.churchGrowth?.stages ?? []).map((row) => [row.label, String(row.count)]),
    ];
    const trendChart = (data?.attendanceTrend ?? []).map((row) => ({
      ...row,
      label: formatSundayLabel(row.date),
    }));
    const unitBar = (data?.sundayAttendance ?? []).map((row) => ({
      name: row.unitName.length > 12 ? `${row.unitName.slice(0, 10)}…` : row.unitName,
      present: row.present,
      absent: row.absent,
    }));
    const stageBar = (data?.churchGrowth?.stages ?? []).map((row) => ({
      name: row.label.length > 14 ? `${row.label.slice(0, 12)}…` : row.label,
      count: row.count,
    }));

    return (
      <div id="workforce-print" className="space-y-6">
        <style>{printStyle}</style>
        <FilterBar
          from={from}
          to={to}
          unitId={unitId}
          units={filterUnits}
          onFrom={setFrom}
          onTo={setTo}
          onUnit={setUnitId}
          showUnit
          onExport={() =>
            downloadCsv('workforce-analytics.csv', ['Section', 'Name', 'A', 'B', 'C'], [
              ...sunday.map((row) => ['Sunday attendance', ...row, '']),
              ...monthly.map((row) => ['Monthly reports', ...row, '']),
              ...growth.map((row) => ['Unit growth', ...row]),
              ...stages.map((row) => ['Church growth', row[0], row[1], '', '']),
            ])
          }
        />
        <Status
          loading={analytics.isLoading}
          error={Boolean(analytics.error)}
          empty={
            !analytics.isLoading &&
            !analytics.error &&
            Boolean(data) &&
            sunday.length === 0 &&
            monthly.length === 0 &&
            growth.length === 0 &&
            trendChart.length === 0
          }
        />
        {data && narrowView === 'unit-growth' ? (
          <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
            <AnalyticsPanel title="Unit growth (joined)" accent="primary">
              <div className="h-56 w-full min-h-[14rem]">
                {(data.unitGrowth ?? []).length === 0 ? (
                  <p className="flex h-full items-center justify-center text-sm text-muted-foreground">No growth data.</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={(data.unitGrowth ?? []).map((row) => ({ name: row.unitName.slice(0, 10), joined: row.joined }))}>
                      <CartesianGrid stroke={gridStroke} vertical={false} />
                      <XAxis dataKey="name" tick={chartTick} />
                      <YAxis tick={chartTick} width={28} />
                      <Tooltip contentStyle={{ fontFamily: 'Anek Latin', fontSize: 12 }} />
                      <Bar dataKey="joined" fill={presentFill} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </AnalyticsPanel>
            <div className="min-w-0 lg:pt-1">
              <DataTable
                headers={['Unit', 'At start', 'Joined', 'At end']}
                rows={(data.unitGrowth ?? []).map((row) => [
                  row.unitName,
                  String(row.membersAtStart),
                  String(row.joined),
                  String(row.membersAtEnd),
                ])}
              />
            </div>
          </div>
        ) : null}
        {data && narrowView === 'church-growth' ? (
          <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
            {stageBar.length > 0 ? (
              <AnalyticsPanel title="Follow-up pipeline (range)" accent="slate">
                <div className="h-56 w-full min-h-[14rem]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stageBar} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke={gridStroke} vertical={false} />
                      <XAxis dataKey="name" tick={chartTick} axisLine={false} tickLine={false} />
                      <YAxis tick={chartTick} axisLine={false} tickLine={false} width={28} />
                      <Tooltip contentStyle={{ fontFamily: 'Anek Latin', fontSize: 12 }} />
                      <Bar dataKey="count" name="Count" fill={presentFill} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </AnalyticsPanel>
            ) : (
              <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                No pipeline stages in this range — counts are in the table.
              </p>
            )}
            <div className="min-w-0 lg:pt-1">
              <DataTable
                headers={['Stage', 'Count']}
                rows={[
                  ['First timers', String(data.churchGrowth?.firstTimers ?? 0)],
                  ...(data.churchGrowth?.stages ?? []).map((row) => [row.label, String(row.count)]),
                ]}
              />
            </div>
          </div>
        ) : null}
        {data && !narrowView ? (
          <>
            <UnassignedLeaderNotice show={leaderUnassigned} />
            <InsightsList insights={data.insights ?? []} />
            <div className="grid gap-6 lg:grid-cols-2">
              <AnalyticsPanel title="Attendance over time" subtitle="Church Hub workforce reporting" accent="primary">
                <div className="h-56 w-full">
                  {trendChart.length === 0 ? (
                    <p className="flex h-full items-center justify-center text-sm text-muted-foreground">No Sundays in range.</p>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={trendChart} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke={gridStroke} vertical={false} />
                        <XAxis dataKey="label" tick={chartTick} axisLine={false} tickLine={false} />
                        <YAxis tick={chartTick} axisLine={false} tickLine={false} width={28} />
                        <Tooltip contentStyle={{ fontFamily: 'Anek Latin', fontSize: 12 }} />
                        <Legend />
                        <Bar dataKey="present" name="Present" fill={presentFill} radius={[4, 4, 0, 0]} />
                        <Bar dataKey="absent" name="Absent" fill={absentFill} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </AnalyticsPanel>
              <AnalyticsPanel title="By unit (range total)" subtitle="Sunday roll call" accent="gold">
                <div className="h-56 w-full">
                  {unitBar.length === 0 ? (
                    <p className="flex h-full items-center justify-center text-sm text-muted-foreground">No unit data.</p>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={unitBar} layout="vertical" margin={{ top: 4, right: 12, left: 4, bottom: 0 }}>
                        <CartesianGrid stroke={gridStroke} horizontal={false} />
                        <XAxis type="number" tick={chartTick} axisLine={false} tickLine={false} />
                        <YAxis type="category" dataKey="name" tick={chartTick} width={72} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={{ fontFamily: 'Anek Latin', fontSize: 12 }} />
                        <Bar dataKey="present" name="Present" fill={presentFill} radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </AnalyticsPanel>
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <AnalyticsPanel title="Monthly meeting reports" accent="gold">
                <div className="h-48 w-full">
                  {(data?.monthlyReports ?? []).length === 0 ? (
                    <p className="flex h-full items-center justify-center text-sm text-muted-foreground">No monthly data.</p>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={(data?.monthlyReports ?? []).slice(0, 12).map((row) => ({
                          label: `${row.month} · ${row.unitName.slice(0, 8)}`,
                          sent: row.sent,
                        }))}
                      >
                        <CartesianGrid stroke={gridStroke} vertical={false} />
                        <XAxis dataKey="label" tick={chartTick} hide={((data?.monthlyReports ?? []).length ?? 0) > 6} />
                        <YAxis tick={chartTick} width={28} />
                        <Tooltip contentStyle={{ fontFamily: 'Anek Latin', fontSize: 12 }} />
                        <Bar dataKey="sent" fill={absentFill} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </AnalyticsPanel>
              <AnalyticsPanel title="Unit growth (joined)" accent="primary">
                <div className="h-48 w-full">
                  {(data?.unitGrowth ?? []).length === 0 ? (
                    <p className="flex h-full items-center justify-center text-sm text-muted-foreground">No growth data.</p>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={(data?.unitGrowth ?? []).map((row) => ({ name: row.unitName.slice(0, 10), joined: row.joined }))}>
                        <CartesianGrid stroke={gridStroke} vertical={false} />
                        <XAxis dataKey="name" tick={chartTick} />
                        <YAxis tick={chartTick} width={28} />
                        <Tooltip contentStyle={{ fontFamily: 'Anek Latin', fontSize: 12 }} />
                        <Bar dataKey="joined" fill={presentFill} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </AnalyticsPanel>
            </div>
            {stageBar.length > 0 ? (
              <AnalyticsPanel title="Follow-up pipeline (range)" accent="slate">
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stageBar} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke={gridStroke} vertical={false} />
                      <XAxis dataKey="name" tick={chartTick} axisLine={false} tickLine={false} />
                      <YAxis tick={chartTick} axisLine={false} tickLine={false} width={28} />
                      <Tooltip contentStyle={{ fontFamily: 'Anek Latin', fontSize: 12 }} />
                      <Bar dataKey="count" name="Count" fill={presentFill} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </AnalyticsPanel>
            ) : null}
            <section>
              <h2 className="mb-2 font-display text-lg">Sunday attendance</h2>
              <DataTable headers={['Unit', 'Present', 'Absent']} rows={sunday} />
            </section>
            <section>
              <h2 className="mb-2 font-display text-lg">Monthly meeting reports</h2>
              <DataTable headers={['Unit', 'Month', 'Reports sent']} rows={monthly} />
            </section>
            <section>
              <h2 className="mb-2 font-display text-lg">Unit growth</h2>
              <DataTable headers={['Unit', 'At start', 'Joined', 'At end']} rows={growth} />
            </section>
            <section>
              <h2 className="mb-2 font-display text-lg">Church growth</h2>
              <DataTable headers={['Stage', 'Count']} rows={stages} />
            </section>
          </>
        ) : null}
      </div>
    );
  }

  const rows = (templates.data ?? []).map((row) => [row.name, row.channel, row.subject ?? '', row.body]);
  return (
    <div id="workforce-print">
      <style>{printStyle}</style>
      <Status
        loading={templates.isLoading}
        error={Boolean(templates.error)}
        empty={!templates.isLoading && !templates.error && rows.length === 0}
      />
      {!templates.isLoading && !templates.error && rows.length > 0 ? (
        <DataTable mobileStack headers={['Name', 'Channel', 'Subject', 'Body']} rows={rows} />
      ) : null}
    </div>
  );
}