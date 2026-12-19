'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  BarChart3,
  FileText,
  Layers,
  Loader2,
  Mail,
  MapPin,
  Network,
  Users,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { MinistryCellsKpiStrip } from '@/components/ministry-cells/MinistryCellsKpiStrip';
import type { BranchRow, MinistryCellsContext } from '@/components/ministry-cells/types';
import { EnterpriseHero, EnterpriseShell } from '@/components/layout/EnterpriseModuleShell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormSelect } from '@/components/ui/form-select';
import { cn } from '@/lib/utils';

const CHART_COLORS = ['#0d9488', '#f59e0b', '#6366f1', '#ec4899', '#64748b'];

const TOOL_CARDS = [
  {
    href: '/dashboard/ministry-cells',
    title: 'All Cells',
    description: 'Branch directory, ministers, and cell setup.',
    icon: Network,
    tone: 'bg-teal-50 text-teal-900 ring-teal-200',
  },
  {
    href: '/dashboard/ministry-cells',
    title: 'Cell map',
    description: 'Mapped cells and geographic coverage.',
    icon: MapPin,
    tone: 'bg-sky-50 text-sky-900 ring-sky-200',
  },
  {
    href: '/dashboard/ministry-cells',
    title: 'Analytics',
    description: 'Attendance trends, exports, and insights.',
    icon: BarChart3,
    tone: 'bg-violet-50 text-violet-900 ring-violet-200',
  },
  {
    href: '/dashboard/ministry-cells',
    title: 'Org structure',
    description: 'Provinces, districts, zones, and leaders.',
    icon: Layers,
    tone: 'bg-amber-50 text-amber-900 ring-amber-200',
  },
  {
    href: '/dashboard/ministry-cells',
    title: 'Leads & rollups',
    description: 'Membership leads, org rollups, and report packages.',
    icon: Users,
    tone: 'bg-rose-50 text-rose-900 ring-rose-200',
  },
  {
    href: '/dashboard/ministry-cells/ministers',
    title: 'Cell ministers',
    description: 'Provision and manage cell minister accounts.',
    icon: Mail,
    tone: 'bg-indigo-50 text-indigo-900 ring-indigo-200',
  },
  {
    href: '/dashboard/ministry-cells',
    title: 'Reports',
    description: 'Report packages and provincial submissions.',
    icon: FileText,
    tone: 'bg-emerald-50 text-emerald-900 ring-emerald-200',
  },
] as const;

export function WsfCommandCentre() {
  const [provinceFilter, setProvinceFilter] = useState<string>('all');

  const { data: ctx, isLoading: ctxLoading, error: ctxError } = useApiQuery<MinistryCellsContext>(
    ['ministry-cells', 'context'],
    '/ministry-cells/context',
  );

  const { data: branches = [], isLoading: branchesLoading } = useApiQuery<BranchRow[]>(
    ['ministry-cells', 'branches'],
    '/ministry-cells/branches',
    { enabled: !!ctx && ctx.role !== 'none' },
  );

  const provinces = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of branches) {
      if (b.province?.id) map.set(b.province.id, b.province.name);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [branches]);

  const filtered = useMemo(() => {
    if (provinceFilter === 'all') return branches;
    return branches.filter((b) => b.provinceId === provinceFilter);
  }, [branches, provinceFilter]);

  const coveragePie = useMemo(() => {
    const mapped = filtered.filter((b) => b.provinceId).length;
    const unmapped = filtered.length - mapped;
    return [
      { name: 'Mapped to province', value: mapped },
      { name: 'Unmapped', value: unmapped },
    ].filter((row) => row.value > 0);
  }, [filtered]);

  const leaderPie = useMemo(() => {
    const assigned = filtered.filter((b) => b.leader).length;
    const open = filtered.length - assigned;
    return [
      { name: 'With minister', value: assigned },
      { name: 'Unassigned', value: open },
    ].filter((row) => row.value > 0);
  }, [filtered]);

  if (ctxLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (ctxError || !ctx || ctx.role === 'none') {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center text-sm text-slate-600">
        You do not have access to the WSF Command Centre.
      </div>
    );
  }

  return (
    <EnterpriseShell>
      <EnterpriseHero
        title="WSF Command Centre"
        description="Filterable cell KPIs and quick links into Ministry/Cells tools."
      />
      <div className="mt-6 space-y-8">
        <Card>
          <CardHeader className="flex flex-col gap-3 pb-2 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-base font-semibold">Cells overview</CardTitle>
            {provinces.length > 0 ? (
              <FormSelect
                className="w-full sm:w-52"
                value={provinceFilter}
                onChange={(e) => setProvinceFilter(e.target.value)}
                aria-label="Filter by province"
              >
                <option value="all">All provinces</option>
                {provinces.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </FormSelect>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-6">
            {branchesLoading ? (
              <div className="flex justify-center py-6">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <>
                <MinistryCellsKpiStrip branches={filtered} />
                <div className="grid gap-4 md:grid-cols-2">
                  <MiniPie title="Province mapping" data={coveragePie} />
                  <MiniPie title="Minister assignment" data={leaderPie} />
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <section aria-labelledby="wsf-tools-heading">
          <h2
            id="wsf-tools-heading"
            className="mb-3 font-heading text-lg font-semibold text-slate-900"
          >
            Tools
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {TOOL_CARDS.map((card) => (
              <Link key={card.title} href={card.href} className="group block focus:outline-none">
                <div
                  className={cn(
                    'flex h-full flex-col rounded-xl p-4 ring-1 transition-shadow group-hover:shadow-md group-focus-visible:ring-2 group-focus-visible:ring-offset-2',
                    card.tone,
                  )}
                >
                  <card.icon className="mb-3 h-6 w-6 opacity-90" aria-hidden />
                  <p className="font-semibold">{card.title}</p>
                  <p className="mt-1 text-sm opacity-80">{card.description}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </EnterpriseShell>
  );
}

function MiniPie({ title, data }: { title: string; data: { name: string; value: number }[] }) {
  if (data.length === 0) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-slate-700">{title}</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-500">No cells in this filter yet.</CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-slate-700">{title}</CardTitle>
      </CardHeader>
      <CardContent className="h-48">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={40} outerRadius={64} paddingAngle={2}>
              {data.map((_, i) => (
                <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}