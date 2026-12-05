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
  const copy = WORKFORCE_PAGE_COPY[section];
  const allowed = workforceSectionAllowed(access.isChurchStaff, access.workforceLeaderUnitIds);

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
      <div data-testid={`workforce-${section}`}>
        <EnterpriseHero eyebrow="Workforce" title={copy.title} description={copy.description} />
        {section === 'attendance' || section === 'meeting-reports' || section === 'analytics' || section === 'message-templates' ? (
          <WorkforceReports section={section} />
        ) : null}
        {section === 'calendar' ? <WorkforceCalendar /> : null}
        {section === 'messages' ? <WorkforceMessages /> : null}
        {section === 'notifications' ? <WorkforceNotifications /> : null}
      </div>
    </EnterpriseShell>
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
