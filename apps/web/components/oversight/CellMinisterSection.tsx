'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { EnterpriseContent, EnterpriseHero, EnterpriseShell } from '@/components/layout/EnterpriseModuleShell';
import { WsfDashboard } from '@/components/oversight/WsfDashboard';
import { WsfCalendar, WsfConnect, WsfInvite } from '@/components/oversight/WsfPhaseFive';
import { BranchRollCallPanel } from '@/components/ministry-cells/BranchRollCallPanel';
import { BranchWeeklyAttendancePanel } from '@/components/ministry-cells/BranchWeeklyAttendancePanel';
import { CellMinisterRemindersPanel } from '@/components/ministry-cells/CellMinisterRemindersPanel';
import { CellMinisterMembersSection } from '@/components/ministry-cells/CellMinisterMembersSection';
import { CellMinisterIncidentsSection } from '@/components/ministry-cells/CellMinisterIncidentsSection';
import { CellMinisterTeachingSection } from '@/components/ministry-cells/CellMinisterTeachingSection';
import { CellMinisterPerformanceSection } from '@/components/ministry-cells/CellMinisterPerformanceSection';
import { useCellMinisterBranch } from '@/components/ministry-cells/use-cell-minister-branch';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { memberHomePath } from '@/lib/session-role';
import {
  CELL_MINISTER_PAGE_COPY,
  type CellMinisterSection as Section,
} from '@/lib/oversight-nav';

function BranchLoader({
  children,
}: {
  children: (branchId: string, refetchBranch: () => void) => React.ReactNode;
}) {
  const dash = useCellMinisterBranch();
  if (dash.isLoading) {
    return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;
  }
  if (!dash.data?.branchId) {
    return <p className="text-sm text-destructive">Cell workspace could not be loaded.</p>;
  }
  const refetchBranch = () => {
    void dash.refetch();
  };
  return <>{children(dash.data.branchId, refetchBranch)}</>;
}

export function CellMinisterSection({ section }: { section: Section }) {
  const router = useRouter();
  const access = useModuleAccess();
  const copy = CELL_MINISTER_PAGE_COPY[section];
  const allowed =
    !access.isChurchStaff && access.isCellBranchWorkspaceUser;

  useEffect(() => {
    if (access.isLoading || allowed) return;
    router.replace(
      memberHomePath({
        isCellBranchWorkspaceUser: access.isCellBranchWorkspaceUser,
        workforceLeaderUnitIds: access.workforceLeaderUnitIds,
        unitAdminUnitIds: access.unitAdminUnitIds,
        unitDeputyUnitIds: access.unitDeputyUnitIds,
        establishmentLeaderUnitIds: access.establishmentLeaderUnitIds,
        canAccessFollowUp: access.canAccessFollowUp,
        establishmentMode: access.establishmentAccess.mode,
      }),
    );
  }, [access, allowed, router]);

  if (access.isLoading || !allowed) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <EnterpriseShell className="min-w-0">
      <div data-testid={`cell-minister-${section}`} className="min-w-0">
        <EnterpriseHero eyebrow="Cell Minister" title={copy.title} description={copy.description} />
        <EnterpriseContent>
        {section === 'overview' ? <WsfDashboard /> : null}
        {section === 'roll-call' ? (
          <BranchLoader>{(id) => <BranchRollCallPanel branchId={id} />}</BranchLoader>
        ) : null}
        {section === 'attendance' ? (
          <BranchLoader>
            {(id, refetch) => (
              <BranchWeeklyAttendancePanel branchId={id} canManage onChanged={refetch} />
            )}
          </BranchLoader>
        ) : null}
        {section === 'incidents' ? <CellMinisterIncidentsSection /> : null}
        {section === 'members' ? <CellMinisterMembersSection /> : null}
        {section === 'teaching' ? <CellMinisterTeachingSection /> : null}
        {section === 'performance' ? <CellMinisterPerformanceSection /> : null}
        {section === 'reminders' ? (
          <BranchLoader>{(id) => <CellMinisterRemindersPanel branchId={id} />}</BranchLoader>
        ) : null}
        {section === 'connect' ? <WsfConnect /> : null}
        {section === 'calendar' ? <WsfCalendar /> : null}
        {section === 'invite' ? <WsfInvite /> : null}
        </EnterpriseContent>
      </div>
    </EnterpriseShell>
  );
}