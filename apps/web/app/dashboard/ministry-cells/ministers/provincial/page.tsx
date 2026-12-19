'use client';

import { ModuleGate } from '@/components/app/ModuleGate';
import { OrgMinistersPage } from '@/components/ministry-cells/OrgMinistersPage';

export default function ProvincialMinistersRoute() {
  return (
    <ModuleGate gate="ministryCells">
      <OrgMinistersPage level="province" />
    </ModuleGate>
  );
}