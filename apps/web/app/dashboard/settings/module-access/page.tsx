'use client';

import Link from 'next/link';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { isChurchLeadershipRole } from '@/lib/session-role';
import {
  EnterpriseContent,
  EnterpriseHero,
  EnterpriseShell,
} from '@/components/layout/EnterpriseModuleShell';
import { Button } from '@/components/ui/button';
import { ModuleAccessGrantsPanel } from '@/components/settings/ModuleAccessGrantsPanel';

export default function ModuleAccessSettingsPage() {
  const { userRoles, isLoading } = useModuleAccess();
  const allowed = isChurchLeadershipRole(userRoles);

  if (isLoading) {
    return (
      <EnterpriseShell>
        <EnterpriseContent>
          <p className="text-sm text-muted-foreground">Loading…</p>
        </EnterpriseContent>
      </EnterpriseShell>
    );
  }

  if (!allowed) {
    return (
      <EnterpriseShell>
        <EnterpriseHero title="Module access" description="Church admin and pastor only." />
        <EnterpriseContent>
          <p className="text-sm text-muted-foreground">You do not have permission to manage module access.</p>
          <Button variant="outline" className="mt-4" asChild>
            <Link href="/dashboard/settings">Back to settings</Link>
          </Button>
        </EnterpriseContent>
      </EnterpriseShell>
    );
  }

  return (
    <EnterpriseShell>
      <EnterpriseHero
        title="Module access"
        description="Show or hide modules for a member, service unit, or leader role. Role checks still apply on the server."
      />
      <EnterpriseContent>
        <div className="mb-4">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/dashboard/settings">← Settings</Link>
          </Button>
        </div>
        <ModuleAccessGrantsPanel />
      </EnterpriseContent>
    </EnterpriseShell>
  );
}