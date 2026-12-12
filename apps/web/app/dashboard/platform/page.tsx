'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  Layers,
  Loader2,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { MODULE_DESCRIPTIONS } from '@/lib/module-descriptions';
import { PlatformConsoleShell } from '@/components/platform/PlatformConsoleShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatPence } from '@/lib/wisdom365-api';

interface AnalyticsDashboard {
  generatedAt: string;
  tenants: { total: number; active: number; newLast7Days: number; newLast30Days: number };
  users: { total: number; activeLast7Days: number };
  members: { total: number };
  accessControl: { moduleGrantRules: number };
  performance: {
    activeUserRate7d: number;
    avgMembersPerTenant: number;
    avgUsersPerTenant: number;
  };
  wisdom365: { totalRevenuePence: number; activeSubscriptions: number };
  spirify: { adoptionPercent: number; totalSermons: number };
  moduleAdoption: Array<{ module: string; label: string; churchesEnabled: number; percent: number }>;
  recentTenants: Array<{ id: string; name: string; slug: string; isActive: boolean }>;
}

function Kpi({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-bold tabular-nums">{value}</p>
        {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

export default function PlatformOverviewPage() {
  const router = useRouter();
  const { isPlatformOperator, hasPlatformPermission, isLoading: accessLoading } = useModuleAccess();
  const canAnalytics = isPlatformOperator && hasPlatformPermission('platform.analytics:read');
  const canTenants = isPlatformOperator && hasPlatformPermission('platform.tenants:read');

  useEffect(() => {
    if (!accessLoading && !canTenants) router.replace('/dashboard');
  }, [accessLoading, canTenants, router]);

  const { data, isLoading, isError } = useApiQuery<AnalyticsDashboard>(
    ['platform-analytics-dashboard'],
    '/platform/analytics/dashboard',
    { enabled: canAnalytics },
  );

  if (accessLoading || !canTenants) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <PlatformConsoleShell
      title="Platform overview"
      description={MODULE_DESCRIPTIONS.platformAnalytics}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" className="bg-white/95" asChild>
            <Link href="/dashboard/platform/modules">
              <Layers className="mr-1.5 h-4 w-4" />
              Module delegation
            </Link>
          </Button>
          <Button size="sm" className="bg-white text-slate-900 hover:bg-slate-100" asChild>
            <Link href="/dashboard/platform/tenants">
              <Building2 className="mr-1.5 h-4 w-4" />
              Manage tenants
            </Link>
          </Button>
        </div>
      }
      contentClassName="space-y-8"
    >
      {!canAnalytics ? (
        <p className="rounded-xl border bg-card px-4 py-6 text-sm text-muted-foreground">
          Analytics is not enabled for this platform role. Tenant and module tools are still available.
        </p>
      ) : isLoading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : isError || !data ? (
        <p className="rounded-xl border border-destructive/30 bg-card px-4 py-6 text-sm text-destructive">
          Platform analytics could not be loaded. Tenant and module tools are still available.
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Active tenants" value={data.tenants.active} hint={`${data.tenants.total} total`} />
            <Kpi
              label="7-day sign-ins"
              value={data.users.activeLast7Days}
              hint={`${data.performance.activeUserRate7d}% of ${data.users.total} users`}
            />
            <Kpi label="Members" value={data.members.total} hint={`~${data.performance.avgMembersPerTenant} per church`} />
            <Kpi
              label="Module rules"
              value={data.accessControl.moduleGrantRules}
              hint="Per-user & unit overrides"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Activity className="h-4 w-4 text-primary" />
                  Performance snapshot
                </CardTitle>
                <CardDescription>Growth and engagement across the fleet</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                <PerfStat
                  icon={TrendingUp}
                  label="New tenants (30d)"
                  value={data.tenants.newLast30Days}
                />
                <PerfStat icon={Users} label="Avg staff / tenant" value={data.performance.avgUsersPerTenant} />
                <PerfStat
                  icon={BarChart3}
                  label="Wisdom365+ revenue"
                  value={formatPence(data.wisdom365.totalRevenuePence)}
                />
                <PerfStat
                  icon={BarChart3}
                  label="Spirify adoption"
                  value={`${data.spirify.adoptionPercent}%`}
                  hint={`${data.spirify.totalSermons} sermons`}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Quick actions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {[
                  { href: '/dashboard/platform/modules', label: 'Delegate modules to tenants' },
                  { href: '/dashboard/platform/analytics', label: 'Full analytics workspace' },
                  { href: '/dashboard/platform/security', label: 'Security audit trail' },
                  { href: '/dashboard/platform/backups', label: 'Backup requests' },
                ].map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted/50"
                  >
                    {item.label}
                    <ArrowRight className="h-4 w-4 text-muted-foreground" />
                  </Link>
                ))}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Module adoption</CardTitle>
                <CardDescription>Share of tenants with each feature enabled</CardDescription>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/dashboard/platform/modules">Open delegation</Link>
              </Button>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {data.moduleAdoption.slice(0, 12).map((m) => (
                  <div
                    key={m.module}
                    className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
                  >
                    <span className="truncate pr-2">{m.label}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{m.percent}%</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent tenants</CardTitle>
            </CardHeader>
            <CardContent className="divide-y">
              {data.recentTenants.map((t) => (
                <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <div>
                    <p className="font-medium">{t.name}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{t.slug}</p>
                  </div>
                  <Button variant="ghost" size="sm" asChild>
                    <Link href={`/dashboard/platform/modules?church=${t.id}`}>Modules</Link>
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </>
      )}
    </PlatformConsoleShell>
  );
}

function PerfStat({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Activity;
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="rounded-lg border bg-muted/20 px-3 py-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </div>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}