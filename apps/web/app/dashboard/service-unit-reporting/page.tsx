'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ClipboardList } from 'lucide-react';
import { DashboardModuleShell } from '@/components/layout/DashboardModuleShell';
import { ServiceUnitReportingPanel } from '@/components/oversight/ServiceUnitReportingPanel';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import {
  isServiceUnitReportingTabId,
  SERVICE_UNIT_REPORTING_TABS,
  type ServiceUnitReportingTabId,
} from '@/lib/service-unit-reporting-tabs';
import { MODULE_DESCRIPTIONS } from '@/lib/module-descriptions';
import { isChurchAdminRole, isPastorRole } from '@/lib/session-role';

const DEFAULT_TAB: ServiceUnitReportingTabId = 'sunday-attendance';

export default function ServiceUnitReportingPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { userRoles } = useModuleAccess();
  const canView = isPastorRole(userRoles) || isChurchAdminRole(userRoles);

  const [activeTab, setActiveTab] = useState<ServiceUnitReportingTabId>(DEFAULT_TAB);

  useEffect(() => {
    if (!canView) {
      router.replace('/dashboard/analytics');
    }
  }, [canView, router]);

  useEffect(() => {
    const fromQuery = searchParams.get('tab')?.trim() ?? '';
    if (isServiceUnitReportingTabId(fromQuery)) {
      setActiveTab(fromQuery);
    }
  }, [searchParams]);

  const tabs = SERVICE_UNIT_REPORTING_TABS.map((t) => ({ id: t.id, label: t.label }));

  if (!canView) {
    return (
      <DashboardModuleShell
        eyebrow="Workforce"
        title="Service Unit Reporting"
        description="Loading…"
      >
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Checking access…
          </CardContent>
        </Card>
      </DashboardModuleShell>
    );
  }

  return (
    <DashboardModuleShell
      eyebrow="Workforce"
      title="Service Unit Reporting"
      moduleTourId="service-unit-reporting"
      description={MODULE_DESCRIPTIONS.serviceUnitReporting}
      badge={
        <Badge className="border border-amber-200/45 bg-amber-400/25 px-3 py-1 text-amber-50 shadow-sm">
          <ClipboardList className="mr-1 inline h-3.5 w-3.5" aria-hidden />
          Reporting
        </Badge>
      }
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={(id) => {
        const next = id as ServiceUnitReportingTabId;
        setActiveTab(next);
        router.replace(`/dashboard/service-unit-reporting?tab=${encodeURIComponent(next)}`, {
          scroll: false,
        });
      }}
      tabAriaLabel="Service unit reporting sections"
      tabSingleRow
    >
      <ServiceUnitReportingPanel activeTabId={activeTab} />
      <p className="mt-6 text-xs text-muted-foreground">
        Membership trends and KPIs remain on{' '}
        <Link href="/dashboard/analytics" className="font-medium text-primary underline-offset-2 hover:underline">
          Analytics
        </Link>
        .
      </p>
    </DashboardModuleShell>
  );
}