'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { ModuleGate } from '@/components/app/ModuleGate';
import { EnterpriseContent, EnterpriseHero, EnterpriseShell } from '@/components/layout/EnterpriseModuleShell';
import { WsfCalendar } from '@/components/oversight/WsfPhaseFive';
import { useModuleAccess } from '@/lib/hooks/use-module-access';

export default function WsfCellCalendarPage() {
  const router = useRouter();
  const { isLoading, isWsfCommandCentreUser, canAccessMinistryCells, isChurchStaff } =
    useModuleAccess();

  useEffect(() => {
    if (isLoading) return;
    const allowed =
      isWsfCommandCentreUser || (isChurchStaff && canAccessMinistryCells);
    if (!allowed) {
      router.replace('/dashboard/lounge');
    }
  }, [isLoading, isWsfCommandCentreUser, canAccessMinistryCells, isChurchStaff, router]);

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const allowed =
    isWsfCommandCentreUser || (isChurchStaff && canAccessMinistryCells);
  if (!allowed) return null;

  return (
    <ModuleGate gate="ministryCells">
      <EnterpriseShell>
        <EnterpriseHero
          title="WSF Cell Calendar"
          description="Birthdays and church occasions across cells in your oversight scope."
        />
        <EnterpriseContent bare>
          <WsfCalendar />
        </EnterpriseContent>
      </EnterpriseShell>
    </ModuleGate>
  );
}