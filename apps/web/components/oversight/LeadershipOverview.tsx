'use client';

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

const COLORS = ['#d6b08a', '#c4b7ae', '#b9a28a', '#8d847c', '#e7d3c3'];

export function LeadershipOverview({ data }: { data: LeadershipOverviewData }) {
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      {data.kpis?.length ? (
        <div className="grid gap-3 sm:grid-cols-3 lg:col-span-2">
          {data.kpis.map((item) => (
            <article key={item.label} className="rounded-2xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">{item.label}</p>
              <p className="mt-1 font-display text-2xl">{item.value}</p>
            </article>
          ))}
        </div>
      ) : null}
      <GrowthCard total={data.totalMembers} points={data.growth} />
      <div className="grid gap-4">
        <Donut title="Gender" slices={data.gender} />
        <Donut title="Age" slices={data.age} />
      </div>
      <MonthGrid events={data.events} />
      <EventList events={data.events} />
    </div>
  );
}

function GrowthCard({ total, points }: { total: number; points: Array<{ label: string; value: number }> }) {
  const max = Math.max(1, ...points.map((point) => point.value));
  const coords = points.map((point, index) => {
    const x = points.length <= 1 ? 0 : (index / (points.length - 1)) * 100;
    const y = 100 - (point.value / max) * 100;
    return `${x},${y}`;
  });
  return (
    <article className="rounded-2xl border bg-card p-4">
      <h2 className="font-display text-lg">Member growth past six months</h2>
      <p className="mt-2 inline-block rounded-md bg-amber-100 px-2 py-0.5 text-sm font-semibold text-amber-900">{total.toLocaleString()}</p>
      <svg viewBox="0 0 100 100" className="mt-4 h-48 w-full" role="img" aria-label="Member growth">
        <polyline fill="none" stroke="#c4a574" strokeWidth="2" points={coords.join(' ')} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground">
        {points.map((point) => (
          <span key={point.label}>{point.label}</span>
        ))}
      </div>
    </article>
  );
}

function Donut({ title, slices }: { title: string; slices: OverviewSlice[] }) {
  const gradient = slices.length
    ? `conic-gradient(${slices
        .map((slice, index) => {
          const start = slices.slice(0, index).reduce((sum, item) => sum + item.pct, 0);
          return `${COLORS[index % COLORS.length]} ${start}% ${start + slice.pct}%`;
        })
        .join(',')})`
    : 'conic-gradient(#e5e7eb 0 100%)';
  return (
    <article className="flex items-center gap-4 rounded-2xl border bg-card p-4">
      <div className="relative h-24 w-24 shrink-0 rounded-full" style={{ background: gradient }}>
        <div className="absolute inset-4 rounded-full bg-card" />
      </div>
      <div className="min-w-0">
        <h2 className="font-display text-lg">{title}</h2>
        <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
          {slices.map((slice, index) => (
            <li key={slice.label}>
              <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: COLORS[index % COLORS.length] }} />
              {slice.label} ({slice.pct}%)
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
  const marked = new Set(events.filter((event) => {
    const when = new Date(event.when);
    return when.getFullYear() === year && when.getMonth() === month;
  }).map((event) => new Date(event.when).getDate()));
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, index) => index + 1)];
  return (
    <article className="rounded-2xl border bg-card p-4">
      <h2 className="mb-3 font-display text-lg">{now.toLocaleString('en', { month: 'long', year: 'numeric' })}</h2>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, index) => (
          <span key={`${day}-${index}`}>{day}</span>
        ))}
        {cells.map((day, index) => (
          <span key={index} className={`rounded-md py-1 ${day && marked.has(day) ? 'bg-amber-100 text-amber-950' : ''}`}>
            {day ?? ''}
          </span>
        ))}
      </div>
    </article>
  );
}

function EventList({ events }: { events: OverviewEvent[] }) {
  return (
    <article className="rounded-2xl border bg-card p-4">
      <h2 className="mb-3 font-display text-lg">Latest events</h2>
      {events.length === 0 ? <p className="text-sm text-muted-foreground">No upcoming events.</p> : null}
      <ul className="space-y-3">
        {events.map((event) => (
          <li key={`${event.title}-${event.when}`} className="rounded-xl border px-3 py-2">
            <p className="font-medium">{event.title}</p>
            <p className="text-sm text-muted-foreground">
              {new Date(event.when).toLocaleString()} · {event.place}
            </p>
          </li>
        ))}
      </ul>
    </article>
  );
}
