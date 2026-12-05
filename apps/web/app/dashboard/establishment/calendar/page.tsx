'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ModuleGate } from '@/components/app/ModuleGate';
import { FollowUpCalendar } from '@/components/follow-up/FollowUpCalendar';
import { EstablishmentContactDrawer } from '@/components/establishment/EstablishmentContactDrawer';
import { EstablishmentPageFrame, EstablishmentModuleHero } from '@/components/establishment/EstablishmentModuleHero';
import { EnterpriseContent } from '@/components/layout/EnterpriseModuleShell';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { isEstablishmentVolunteerManager } from '@/lib/establishment-leader';
import { usePipelineDefinition } from '@/lib/hooks/use-pipeline-definition';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

function EstablishmentCalendarPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { establishmentAccess, isChurchStaff, establishmentLeaderUnitIds } = useModuleAccess();
  const isVolunteerLeader = isEstablishmentVolunteerManager(
    establishmentAccess,
    isChurchStaff,
    establishmentLeaderUnitIds,
  );
  const { pipeline } = usePipelineDefinition({
    enabled: establishmentAccess.mode !== 'none',
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const fid = searchParams.get('followUpId');
    if (fid) setSelectedId(fid);
  }, [searchParams]);

  useEffect(() => {
    if (establishmentAccess.mode !== 'manager') {
      router.replace('/dashboard/establishment');
    }
  }, [establishmentAccess.mode, router]);

  return (
    <EstablishmentPageFrame hero={<EstablishmentModuleHero canCreate={false} />}>
      <EnterpriseContent>
        {!isVolunteerLeader && establishmentAccess.mode === 'manager' ? (
          <p className="mb-4 text-sm text-muted-foreground">
            Calendar is also available from the Establishment tab bar on the pipeline page.
          </p>
        ) : null}
        <FollowUpCalendar
          selectedId={selectedId}
          onSelect={setSelectedId}
          pipeline={pipeline}
        />
      </EnterpriseContent>
      <EstablishmentContactDrawer selectedId={selectedId} onClose={() => setSelectedId(null)} />
    </EstablishmentPageFrame>
  );
}

export default function EstablishmentCalendarPage() {
  return (
    <ModuleGate gate="followUp">
      <EstablishmentCalendarPageContent />
    </ModuleGate>
  );
}