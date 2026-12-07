'use client';

import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useApiQuery } from '@/lib/hooks/use-api-query';

type AttendanceRow = {
  serviceUnitId: string;
  unitName: string;
  serviceDate: string;
  present: number;
  absent: number;
};

type ReportRow = {
  id: string;
  unitName: string;
  weekStart: string;
  body: string;
  emailedAt: string | null;
  createdAt: string;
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
};

type TemplateRow = {
  id: string;
  name: string;
  channel: string;
  subject: string | null;
  body: string;
};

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

function RangeBar({
  from,
  to,
  onFrom,
  onTo,
  onExport,
}: {
  from: string;
  to: string;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
  onExport: () => void;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
      <label className="text-sm">
        <span className="mb-1 block text-muted-foreground">From</span>
        <input className="rounded-md border bg-background px-3 py-2" type="date" value={from} onChange={(e) => onFrom(e.target.value)} />
      </label>
      <label className="text-sm">
        <span className="mb-1 block text-muted-foreground">To</span>
        <input className="rounded-md border bg-background px-3 py-2" type="date" value={to} onChange={(e) => onTo(e.target.value)} />
      </label>
      <button type="button" className="rounded-md border px-3 py-2 text-sm" onClick={() => window.print()}>
        Print
      </button>
      <button type="button" className="rounded-md border px-3 py-2 text-sm" onClick={onExport}>
        Export
      </button>
    </div>
  );
}

function DataTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  const [scrollTop, setScrollTop] = useState(0);
  const rowHeight = 44;
  const view = 480;
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - 2);
  const count = Math.ceil(view / rowHeight) + 6;
  const visible = rows.slice(start, start + count);
  const tail = Math.max(0, rows.length - (start + visible.length));
  return (
    <div
      className="max-h-[32rem] overflow-auto rounded-xl border"
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
    >
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead className="sticky top-0 z-10 bg-muted/90">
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

function Status({ loading, error }: { loading: boolean; error: boolean }) {
  if (loading) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;
  if (error) return <p className="text-sm text-destructive">This report could not be loaded.</p>;
  return null;
}

export function WorkforceReports({ section }: { section: 'attendance' | 'meeting-reports' | 'analytics' | 'message-templates' }) {
  const initial = useMemo(defaultRange, []);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const query = `from=${from}&to=${to}`;

  const attendance = useApiQuery<AttendanceRow[]>(
    ['workforce-attendance', from, to],
    `/workforce/attendance?${query}`,
    { enabled: section === 'attendance' },
  );
  const reports = useApiQuery<ReportRow[]>(
    ['workforce-reports', from, to],
    `/workforce/meeting-reports?${query}`,
    { enabled: section === 'meeting-reports' },
  );
  const analytics = useApiQuery<Analytics>(
    ['workforce-analytics', from, to],
    `/workforce/analytics?${query}`,
    { enabled: section === 'analytics' },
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

  if (section === 'attendance') {
    const rows = (attendance.data ?? []).map((row) => [row.unitName, row.serviceDate, String(row.present), String(row.absent)]);
    return (
      <div id="workforce-print">
        <style>{printStyle}</style>
        <RangeBar
          from={from}
          to={to}
          onFrom={setFrom}
          onTo={setTo}
          onExport={() => downloadCsv('sunday-attendance.csv', ['Unit', 'Sunday', 'Present', 'Absent'], rows)}
        />
        <Status loading={attendance.isLoading} error={Boolean(attendance.error)} />
        {!attendance.isLoading && !attendance.error ? <DataTable headers={['Unit', 'Sunday', 'Present', 'Absent']} rows={rows} /> : null}
      </div>
    );
  }

  if (section === 'meeting-reports') {
    const rows = (reports.data ?? []).map((row) => [
      row.unitName,
      row.weekStart,
      row.emailedAt ? new Date(row.emailedAt).toLocaleString() : 'Saved',
      row.body,
    ]);
    return (
      <div id="workforce-print">
        <style>{printStyle}</style>
        <RangeBar
          from={from}
          to={to}
          onFrom={setFrom}
          onTo={setTo}
          onExport={() => downloadCsv('meeting-reports.csv', ['Unit', 'Week', 'Sent', 'Report'], rows)}
        />
        <Status loading={reports.isLoading} error={Boolean(reports.error)} />
        {!reports.isLoading && !reports.error ? <DataTable headers={['Unit', 'Week', 'Sent', 'Report']} rows={rows} /> : null}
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
      ['First timers', String(data?.churchGrowth.firstTimers ?? 0)],
      ...(data?.churchGrowth.stages ?? []).map((row) => [row.label, String(row.count)]),
    ];
    return (
      <div id="workforce-print" className="space-y-6">
        <style>{printStyle}</style>
        <RangeBar
          from={from}
          to={to}
          onFrom={setFrom}
          onTo={setTo}
          onExport={() =>
            downloadCsv('workforce-analytics.csv', ['Section', 'Name', 'A', 'B', 'C'], [
              ...sunday.map((row) => ['Sunday attendance', ...row, '']),
              ...monthly.map((row) => ['Monthly reports', ...row, '']),
              ...growth.map((row) => ['Unit growth', ...row]),
              ...stages.map((row) => ['Church growth', row[0], row[1], '', '']),
            ])
          }
        />
        <Status loading={analytics.isLoading} error={Boolean(analytics.error)} />
        {data ? (
          <>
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
      <div className="mb-4 flex gap-3 print:hidden">
        <button type="button" className="rounded-md border px-3 py-2 text-sm" onClick={() => window.print()}>
          Print
        </button>
        <button
          type="button"
          className="rounded-md border px-3 py-2 text-sm"
          onClick={() => downloadCsv('message-templates.csv', ['Name', 'Channel', 'Subject', 'Body'], rows)}
        >
          Export
        </button>
      </div>
      <Status loading={templates.isLoading} error={Boolean(templates.error)} />
      {!templates.isLoading && !templates.error ? (
        <DataTable headers={['Name', 'Channel', 'Subject', 'Body']} rows={rows} />
      ) : null}
    </div>
  );
}
