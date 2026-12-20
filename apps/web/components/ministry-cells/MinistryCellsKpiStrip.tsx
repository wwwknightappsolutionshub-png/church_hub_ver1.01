'use client';

import { AlertTriangle, Network, UserCircle, Users } from 'lucide-react';
import type { BranchRow } from '@/components/ministry-cells/types';
import { ScrollableTabStrip } from '@/components/ui/scrollable-tab-strip';
import { cn } from '@/lib/utils';

export function MinistryCellsKpiStrip({
  branches,
  className,
  disableScrollStrip = false,
  omitIncidentsAndUnassigned = false,
}: {
  branches: BranchRow[];
  className?: string;
  /** WSF Command Centre: avoid horizontal scroll chrome when KPIs fit on one row. */
  disableScrollStrip?: boolean;
  /** Org district/zonal ministers: cells + members only. */
  omitIncidentsAndUnassigned?: boolean;
}) {
  const totalMembers = branches.reduce((n, b) => n + b.memberCount, 0);
  const totalIncidents = branches.reduce((n, b) => n + b.incidentCount, 0);
  const unassigned = branches.filter((b) => !b.leader).length;

  const items = [
    { label: 'Cells', value: branches.length, icon: Network },
    { label: 'Members', value: totalMembers, icon: Users },
    ...(omitIncidentsAndUnassigned
      ? []
      : [
          { label: 'Incidents', value: totalIncidents, icon: AlertTriangle, alert: totalIncidents > 0 },
          {
            label: 'Unassigned Cells',
            value: unassigned,
            icon: UserCircle,
            muted: unassigned === 0,
          },
        ]),
  ];

  const strip = (
    <div
      className={cn(
        'flex min-w-max flex-nowrap items-stretch divide-x divide-slate-200',
        disableScrollStrip && 'w-full min-w-0 flex-wrap gap-y-3 sm:flex-nowrap',
        className,
      )}
      role="group"
      aria-label="Ministry cells summary"
    >
      {items.map(({ label, value, icon: Icon, alert, muted }) => (
        <div
          key={label}
          className={cn(
            'min-w-0 shrink-0 px-2 first:pl-0 last:pr-0 sm:px-4',
            disableScrollStrip && 'flex-1 basis-[45%] sm:basis-0',
          )}
        >
          <div className="flex items-center gap-1.5">
            <Icon
              className={cn(
                'h-3.5 w-3.5 shrink-0',
                alert ? 'text-red-600' : 'text-slate-500',
              )}
              aria-hidden
            />
            <p className="whitespace-nowrap text-[9px] font-semibold uppercase tracking-[0.08em] text-slate-500 sm:text-[10px] sm:tracking-[0.12em]">
              {label}
            </p>
          </div>
          <p
            className={cn(
              'mt-0.5 font-heading text-lg font-bold tabular-nums leading-tight text-slate-900',
              alert && 'text-red-700',
              muted && 'text-slate-400',
            )}
          >
            {value}
          </p>
        </div>
      ))}
    </div>
  );

  if (disableScrollStrip) {
    return strip;
  }

  return (
    <ScrollableTabStrip scrollerClassName="min-w-0" ariaLabel="Ministry cells summary">
      {strip}
    </ScrollableTabStrip>
  );
}
