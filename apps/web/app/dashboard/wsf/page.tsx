'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { ModuleGate } from '@/components/app/ModuleGate';
import { WsfCommandCentre } from '@/components/ministry-cells/WsfCommandCentre';
import { useModuleAccess } from '@/lib/hooks/use-module-access';

export default function WsfCommandCentrePage() {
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
      <WsfCommandCentre />
    </ModuleGate>
  );
}