'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import {
  EnterpriseHero,
  EnterpriseShell,
} from '@/components/layout/EnterpriseModuleShell';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { memberHomePath } from '@/lib/session-role';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { LeadershipOverview, type LeadershipOverviewData } from '@/components/oversight/LeadershipOverview';
import { WorkforceReports } from '@/components/oversight/WorkforceReports';
import { WorkforceCalendar, WorkforceMessages, WorkforceNotifications } from '@/components/oversight/WorkforcePhaseThree';
import { WsfDashboard } from '@/components/oversight/WsfDashboard';
import { WsfCalendar, WsfConnect, WsfInvite } from '@/components/oversight/WsfPhaseFive';
import {
  wsfSectionAllowed,
  workforceSectionAllowed,
  type WorkforceSection,
  type WsfSection,
  WORKFORCE_PAGE_COPY,
  WSF_PAGE_COPY,
} from '@/lib/oversight-nav';
import { useActiveServiceUnit } from '@/lib/active-service-unit';
import { isWorkforceOversightUnitName } from '@/lib/unit-menu-profile';

function homeFor(access: {
  isCellBranchWorkspaceUser: boolean;
  workforceLeaderUnitIds: string[];
  unitAdminUnitIds: string[];
  unitDeputyUnitIds: string[];
  establishmentLeaderUnitIds: string[];
  canAccessFollowUp: boolean;
  establishmentMode: string | null;
}) {
  return memberHomePath({
    isCellBranchWorkspaceUser: access.isCellBranchWorkspaceUser,
    workforceLeaderUnitIds: access.workforceLeaderUnitIds,
    unitAdminUnitIds: access.unitAdminUnitIds,
    unitDeputyUnitIds: access.unitDeputyUnitIds,
    establishmentLeaderUnitIds: access.establishmentLeaderUnitIds,
    canAccessFollowUp: access.canAccessFollowUp,
    establishmentMode: access.establishmentMode,
  });
}

export function WorkforceSection({ section }: { section: WorkforceSection }) {
  const router = useRouter();
  const access = useModuleAccess();
  const { staffSidebarMode, activeUnitId, unitsById } = useActiveServiceUnit();
  const copy = WORKFORCE_PAGE_COPY[section];
  const activeUnitName =
    activeUnitId && unitsById[activeUnitId] ? unitsById[activeUnitId].name : null;
  const staffActingAsWorkforce =
    access.isChurchStaff &&
    staffSidebarMode === 'unit' &&
    !!activeUnitName &&
    isWorkforceOversightUnitName(activeUnitName);
  const allowed = workforceSectionAllowed(
    access.isChurchStaff,
    access.workforceLeaderUnitIds,
    staffActingAsWorkforce,
  );

  useEffect(() => {
    if (access.isLoading || allowed) return;
    router.replace(
      homeFor({
        isCellBranchWorkspaceUser: access.isCellBranchWorkspaceUser,
        workforceLeaderUnitIds: access.workforceLeaderUnitIds,
        unitAdminUnitIds: access.unitAdminUnitIds,
        unitDeputyUnitIds: access.unitDeputyUnitIds,
        establishmentLeaderUnitIds: access.establishmentLeaderUnitIds,
        canAccessFollowUp: access.canAccessFollowUp,
        establishmentMode: access.establishmentAccess.mode,
      }),
    );
  }, [
    access.isLoading,
    access.isCellBranchWorkspaceUser,
    access.workforceLeaderUnitIds,
    access.unitAdminUnitIds,
    access.unitDeputyUnitIds,
    access.establishmentLeaderUnitIds,
    access.canAccessFollowUp,
    access.establishmentAccess.mode,
    allowed,
    router,
  ]);

  if (access.isLoading || !allowed) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <EnterpriseShell>
      <div className="min-w-0" data-testid={`workforce-${section}`}>
        <EnterpriseHero eyebrow="Workforce" title={copy.title} description={copy.description} />
        <div className="min-w-0 px-4 py-4 sm:px-6 md:px-8">
          {section === 'overview' ? <WorkforceOverviewPanel /> : null}
          {section === 'attendance' || section === 'meeting-reports' || section === 'analytics' || section === 'message-templates' ? (
            <WorkforceReports section={section} />
          ) : null}
          {section === 'calendar' ? <WorkforceCalendar /> : null}
          {section === 'messages' ? <WorkforceMessages /> : null}
          {section === 'notifications' ? <WorkforceNotifications /> : null}
        </div>
      </div>
    </EnterpriseShell>
  );
}

function WorkforceOverviewPanel() {
  const { workforceReportingUnitIds, workforceLeaderUnitIds } = useModuleAccess();
  const overview = useApiQuery<LeadershipOverviewData>(['workforce-overview'], '/workforce/overview');
  if (overview.isLoading) return <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />;
  if (overview.error || !overview.data) return <p className="text-sm text-destructive">The overview could not be loaded.</p>;
  const unassigned = workforceLeaderUnitIds.length > 0 && workforceReportingUnitIds.length === 0;
  return (
    <div className="space-y-4">
      {unassigned ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
          No service units are assigned for your reporting access yet. Ask your church admin or pastor to assign units under
          Settings → Workforce reporting. The calendar shows meetings only for assigned units.
        </p>
      ) : null}
      <LeadershipOverview data={overview.data} />
    </div>
  );
}

export function WsfSection({ section }: { section: WsfSection }) {
  const router = useRouter();
  const access = useModuleAccess();
  const copy = WSF_PAGE_COPY[section];
  const allowed = wsfSectionAllowed(access.isChurchStaff, access.isCellBranchWorkspaceUser);

  useEffect(() => {
    if (access.isLoading || allowed) return;
    router.replace(
      homeFor({
        isCellBranchWorkspaceUser: access.isCellBranchWorkspaceUser,
        workforceLeaderUnitIds: access.workforceLeaderUnitIds,
        unitAdminUnitIds: access.unitAdminUnitIds,
        unitDeputyUnitIds: access.unitDeputyUnitIds,
        establishmentLeaderUnitIds: access.establishmentLeaderUnitIds,
        canAccessFollowUp: access.canAccessFollowUp,
        establishmentMode: access.establishmentAccess.mode,
      }),
    );
  }, [
    access.isLoading,
    access.isCellBranchWorkspaceUser,
    access.workforceLeaderUnitIds,
    access.unitAdminUnitIds,
    access.unitDeputyUnitIds,
    access.establishmentLeaderUnitIds,
    access.canAccessFollowUp,
    access.establishmentAccess.mode,
    allowed,
    router,
  ]);

  if (access.isLoading || !allowed) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <EnterpriseShell>
      <div data-testid={`wsf-${section}`}>
        <EnterpriseHero eyebrow="WSF" title={copy.title} description={copy.description} />
        {section === 'dashboard' ? <WsfDashboard /> : null}
        {section === 'connect' ? <WsfConnect /> : null}
        {section === 'calendar' ? <WsfCalendar /> : null}
        {section === 'invite' ? <WsfInvite /> : null}
      </div>
    </EnterpriseShell>
  );
}
