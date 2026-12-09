'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ModuleGate } from '@/components/app/ModuleGate';
import { FollowUpMessageTemplatesPanel } from '@/components/follow-up/FollowUpMessageTemplatesPanel';
import { EstablishmentContactDrawer } from '@/components/establishment/EstablishmentContactDrawer';
import { EstablishmentPageFrame, EstablishmentModuleHero } from '@/components/establishment/EstablishmentModuleHero';
import { EnterpriseContent } from '@/components/layout/EnterpriseModuleShell';
import { useApiQuery } from '@/lib/hooks/use-api-query';

function EstablishmentTemplatesPageContent() {
  const searchParams = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const followUpId = searchParams.get('followUpId') ?? selectedId;
  const followUpKey = followUpId ?? '';

  useEffect(() => {
    const fid = searchParams.get('followUpId');
    if (fid) setSelectedId(fid);
  }, [searchParams]);

  const { data: contact } = useApiQuery<{ contactName: string }>(
    ['follow-up', followUpKey],
    `/follow-up/${followUpKey}`,
    { enabled: Boolean(followUpId) },
  );

  return (
    <EstablishmentPageFrame hero={<EstablishmentModuleHero canCreate={false} />}>
      <EnterpriseContent>
        <FollowUpMessageTemplatesPanel
          followUpId={followUpId}
          contactName={contact?.contactName}
        />
      </EnterpriseContent>
      <EstablishmentContactDrawer
        selectedId={followUpId}
        onClose={() => setSelectedId(null)}
      />
    </EstablishmentPageFrame>
  );
}

export default function EstablishmentTemplatesPage() {
  return (
    <ModuleGate gate="followUp">
      <EstablishmentTemplatesPageContent />
    </ModuleGate>
  );
}