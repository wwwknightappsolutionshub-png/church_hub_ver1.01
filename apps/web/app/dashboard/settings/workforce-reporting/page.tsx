'use client';

import Link from 'next/link';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { isChurchLeadershipRole } from '@/lib/session-role';
import { WorkforceReportingAssignmentsPanel } from '@/components/settings/WorkforceReportingAssignmentsPanel';
import { Button } from '@/components/ui/button';

export default function WorkforceReportingSettingsPage() {
  const { userRoles, isLoading } = useModuleAccess();
  if (isLoading) return null;
  if (!isChurchLeadershipRole(userRoles)) {
    return (
      <div className="p-6">
        <p className="text-sm text-muted-foreground">Church admin or pastor access required.</p>
        <Button asChild variant="link" className="px-0">
          <Link href="/dashboard/settings">Back to settings</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <div>
        <h1 className="font-display text-2xl">Workforce reporting assignments</h1>
        <p className="text-sm text-muted-foreground">Control which service units each Workforce leader can report on.</p>
      </div>
      <WorkforceReportingAssignmentsPanel />
    </div>
  );
}