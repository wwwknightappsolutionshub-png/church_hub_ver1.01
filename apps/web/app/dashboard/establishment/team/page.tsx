'use client';

import { useMemo, useState } from 'react';
import { ModuleGate } from '@/components/app/ModuleGate';
import { EstablishmentPageFrame, EstablishmentModuleHero } from '@/components/establishment/EstablishmentModuleHero';
import { EnterpriseContent } from '@/components/layout/EnterpriseModuleShell';
import { UnitLeadershipModal } from '@/components/service-units/UnitLeadershipModal';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { isEstablishmentVolunteerManager } from '@/lib/establishment-leader';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { FormSelect } from '@/components/ui/form-select';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

interface ServiceUnitRow {
  id: string;
  name: string;
}

function EstablishmentTeamPageContent() {
  const router = useRouter();
  const { establishmentAccess, isChurchStaff, establishmentLeaderUnitIds } = useModuleAccess();
  const isVolunteerLeader = isEstablishmentVolunteerManager(
    establishmentAccess,
    isChurchStaff,
    establishmentLeaderUnitIds,
  );

  const { data: units = [] } = useApiQuery<ServiceUnitRow[]>(
    ['service-units'],
    '/service-units',
    { enabled: establishmentLeaderUnitIds.length > 0 },
  );

  const establishmentUnits = useMemo(
    () => units.filter((u) => establishmentLeaderUnitIds.includes(u.id)),
    [units, establishmentLeaderUnitIds],
  );

  const [unitId, setUnitId] = useState('');

  useEffect(() => {
    if (!unitId && establishmentUnits[0]?.id) {
      setUnitId(establishmentUnits[0].id);
    }
  }, [establishmentUnits, unitId]);

  useEffect(() => {
    if (!isVolunteerLeader && !isChurchStaff) {
      router.replace('/dashboard/establishment');
    }
  }, [isVolunteerLeader, isChurchStaff, router]);

  if (!unitId) {
    return (
      <EstablishmentPageFrame hero={<EstablishmentModuleHero canCreate={false} />}>
        <EnterpriseContent>
          <p className="text-sm text-muted-foreground">
            No Establishment unit leadership found for your account.
          </p>
        </EnterpriseContent>
      </EstablishmentPageFrame>
    );
  }

  return (
    <EstablishmentPageFrame hero={<EstablishmentModuleHero canCreate={false} />}>
      <EnterpriseContent>
        <div className="space-y-4">
        {establishmentUnits.length > 1 ? (
          <label className="block max-w-md space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Establishment unit</span>
            <FormSelect
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={unitId}
              onChange={(e) => setUnitId(e.target.value)}
              aria-label="Select establishment unit"
            >
              {establishmentUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </FormSelect>
          </label>
        ) : null}
        <UnitLeadershipModal
          open
          embedded
          deputiesOnly={!isChurchStaff}
          unitId={unitId}
          variant="add-leader"
          onClose={() => undefined}
        />
        </div>
      </EnterpriseContent>
    </EstablishmentPageFrame>
  );
}

export default function EstablishmentTeamPage() {
  return (
    <ModuleGate gate="followUp">
      <EstablishmentTeamPageContent />
    </ModuleGate>
  );
}