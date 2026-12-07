'use client';

import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export type OverviewSlice = { label: string; pct: number };
export type OverviewEvent = { title: string; when: string; place: string };
export type LeadershipOverviewData = {
  totalMembers: number;
  growth: Array<{ label: string; value: number }>;
  gender: OverviewSlice[];
  age: OverviewSlice[];
  events: OverviewEvent[];
  kpis?: Array<{ label: string; value: string }>;
};

const chartTick = { fontSize: 11, fontFamily: 'Montserrat', fill: '#64748b' };
const gridStroke = '#e2e8f0';
const CHART_COLORS = ['hsl(var(--primary))', 'hsl(var(--gold))', '#94a3b8', '#cbd5e1', '#e2e8f0'];

export function LeadershipOverview({
  data,
  layout = 'oversight',
}: {
  data: LeadershipOverviewData;
  layout?: 'oversight' | 'dashboard';
}) {
  const dashboard = layout === 'dashboard';
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      {!dashboard && data.kpis?.length ? (
        <div className="grid gap-3 sm:grid-cols-3 lg:col-span-2">
          {data.kpis.map((item) => (
            <article
              key={item.label}
              className="rounded-xl border border-slate-200/80 bg-card p-4 shadow-sm dark:border-slate-800"
            >
              <p className="text-sm text-muted-foreground">{item.label}</p>
              <p className="mt-1 font-display text-2xl tabular-nums text-foreground">{item.value}</p>
            </article>
          ))}
        </div>
      ) : null}
      <GrowthCard showTotal={!dashboard} total={data.totalMembers} points={data.growth} />
      <div className="grid gap-4">
        <SliceChart title="Gender" slices={data.gender} />
        <SliceChart title="Age" slices={data.age} />
      </div>
      {!dashboard ? <MonthGrid events={data.events} /> : null}
    </div>
  );
}

function GrowthCard({
  total,
  points,
  showTotal = true,
}: {
  total: number;
  points: Array<{ label: string; value: number }>;
  showTotal?: boolean;
}) {
  const chartData = points.map((point) => ({ label: point.label, members: point.value }));
  return (
    <article className="rounded-xl border border-slate-200/80 border-l-[3px] border-l-slate-900 bg-card p-4 shadow-sm dark:border-slate-800 dark:border-l-slate-100">
      <h2 className="font-display text-lg">Member growth · last six months</h2>
      {showTotal ? (
        <p className="mt-2 inline-block rounded-md bg-primary/10 px-2 py-0.5 text-sm font-semibold text-primary tabular-nums">
          {total.toLocaleString()} total
        </p>
      ) : null}
      <div className="mt-4 h-52 w-full">
        {chartData.length === 0 ? (
          <p className="flex h-full items-center justify-center text-sm text-muted-foreground">No membership data yet.</p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={chartTick} axisLine={false} tickLine={false} />
              <YAxis tick={chartTick} axisLine={false} tickLine={false} width={36} />
              <Tooltip
                contentStyle={{ fontFamily: 'Montserrat', fontSize: 12, borderRadius: 8 }}
                formatter={(value: number) => [value.toLocaleString(), 'Members']}
              />
              <Line
                type="monotone"
                dataKey="members"
                stroke="hsl(var(--primary))"
                strokeWidth={2}
                dot={{ r: 3, fill: 'hsl(var(--gold))' }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </article>
  );
}

function SliceChart({ title, slices }: { title: string; slices: OverviewSlice[] }) {
  const chartData = slices.map((slice) => ({ name: slice.label, value: slice.pct }));
  return (
    <article className="rounded-xl border border-slate-200/80 border-l-[3px] border-l-amber-500 bg-card p-4 shadow-sm dark:border-slate-800">
      <h2 className="font-display text-lg">{title}</h2>
      <div className="mt-3 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <div className="h-28 w-28 shrink-0">
          {chartData.length === 0 ? (
            <div className="flex h-full items-center justify-center rounded-full bg-muted text-xs text-muted-foreground">—</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={chartData} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="90%" paddingAngle={2}>
                  {chartData.map((_, index) => (
                    <Cell key={index} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ fontFamily: 'Montserrat', fontSize: 12, borderRadius: 8 }}
                  formatter={(value: number, _name, item) => [`${value}%`, item.payload.name]}
                />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
        <ul className="min-w-0 flex-1 space-y-1 text-sm text-muted-foreground">
          {slices.map((slice, index) => (
            <li key={slice.label} className="flex items-center gap-2">
              <span
                className="inline-block h-2 w-2 shrink-0 rounded-full"
                style={{ background: CHART_COLORS[index % CHART_COLORS.length] }}
              />
              <span className="truncate">
                {slice.label} ({slice.pct}%)
              </span>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

function MonthGrid({ events }: { events: OverviewEvent[] }) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const byDay = new Map<number, number>();
  for (const event of events) {
    const when = new Date(event.when);
    if (when.getFullYear() === year && when.getMonth() === month) {
      const day = when.getDate();
      byDay.set(day, (byDay.get(day) ?? 0) + 1);
    }
  }
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, index) => index + 1)];
  return (
    <article className="rounded-xl border border-slate-200/80 border-l-[3px] border-l-primary bg-card p-4 shadow-sm dark:border-slate-800 lg:col-span-2">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <h2 className="font-display text-lg">{now.toLocaleString('en', { month: 'long', year: 'numeric' })}</h2>
        <p className="text-xs text-muted-foreground">Days with scheduled unit meetings are highlighted.</p>
      </div>
      <div className="grid grid-cols-7 gap-1.5 text-center text-sm">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
          <span key={day} className="py-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {day}
          </span>
        ))}
        {cells.map((day, index) => {
          const count = day ? byDay.get(day) : undefined;
          const today = day === now.getDate();
          return (
            <span
              key={index}
              className={`flex min-h-[2.75rem] flex-col items-center justify-center rounded-lg py-1 tabular-nums ${
                day && count
                  ? 'bg-primary/15 font-semibold text-primary'
                  : today
                    ? 'ring-1 ring-primary/40'
                    : ''
              } ${!day ? 'opacity-0' : 'text-foreground'}`}
            >
              {day ?? ''}
              {count && count > 1 ? <span className="text-[10px] font-normal text-muted-foreground">{count}</span> : null}
            </span>
          );
        })}
      </div>
    </article>
  );
}