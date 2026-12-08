'use client';

import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { Button } from '@/components/ui/button';
import { CellDeputyAssignPanel } from '@/components/ministry-cells/CellDeputyAssignPanel';
import type { MinistryCellsContext } from '@/components/ministry-cells/types';

type Dashboard = {
  branchId: string;
  branchName: string;
  canAssignLeaders: boolean;
  memberCount: number;
  lastAttendance: { presentCount: number; weekStart: string } | null;
  saturdayReport: 'waiting' | 'pending' | 'submitted';
};

const QUICK_LINKS: { href: string; label: string }[] = [
  { href: '/dashboard/cell-minister/roll-call', label: 'Roll call' },
  { href: '/dashboard/cell-minister/attendance', label: 'Submit attendance' },
  { href: '/dashboard/cell-minister/incidents', label: 'Incidents' },
  { href: '/dashboard/cell-minister/members', label: 'Members' },
  { href: '/dashboard/cell-minister/teaching', label: 'Teaching' },
  { href: '/dashboard/cell-minister/reminders', label: 'Reminders' },
  { href: '/dashboard/cell-minister/performance', label: 'Performance' },
  { href: '/dashboard/cell-minister/connect', label: 'Connect' },
  { href: '/dashboard/cell-minister/calendar', label: 'Calendar' },
  { href: '/dashboard/cell-minister/invite', label: 'Invite' },
];

export function WsfDashboard() {
  const dashboard = useApiQuery<Dashboard>(['wsf-dashboard'], '/ministry-cells/wsf/dashboard');
  const { data: ctx } = useApiQuery<MinistryCellsContext>(
    ['ministry-cells', 'context'],
    '/ministry-cells/context',
  );
  const data = dashboard.data;

  if (dashboard.isLoading) {
    return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;
  }
  if (dashboard.error || !data) {
    return <p className="text-sm text-destructive">The cell overview could not be loaded.</p>;
  }

  const last = data.lastAttendance
    ? `${data.lastAttendance.presentCount} · ${new Date(data.lastAttendance.weekStart).toLocaleDateString()}`
    : 'None yet';

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Last attendance</p>
          <p className="mt-1 font-display text-2xl">{last}</p>
        </article>
        <article
          className={`rounded-2xl border p-4 ${data.saturdayReport === 'pending' ? 'border-orange-500 bg-orange-50' : 'bg-card'}`}
        >
          <p className="text-sm text-muted-foreground">Saturday report</p>
          <p className="mt-1 font-display text-2xl">
            {data.saturdayReport === 'pending'
              ? 'Pending'
              : data.saturdayReport === 'submitted'
                ? 'Submitted'
                : 'Not due yet'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{data.branchName}</p>
        </article>
        <article className="rounded-2xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Members</p>
          <p className="mt-1 font-display text-2xl">{data.memberCount}</p>
        </article>
      </div>

      <div className="flex flex-wrap gap-2">
        {QUICK_LINKS.map((item) => (
          <Button key={item.href} variant="outline" size="sm" asChild>
            <Link href={item.href}>{item.label}</Link>
          </Button>
        ))}
      </div>

      {data.canAssignLeaders ? (
        <CellDeputyAssignPanel
          scope="branch"
          scopeId={data.branchId}
          canAssign
          canRemove={!!ctx?.canRemoveDeputies}
          canRequestRemoval={!!ctx?.canRequestDeputyRemoval}
        />
      ) : null}
    </div>
  );
}