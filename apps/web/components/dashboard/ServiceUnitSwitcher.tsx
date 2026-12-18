'use client';

import { useMemo } from 'react';
import { usePathname } from 'next/navigation';
import {
  MINISTRY_CELLS_HAT_CELL_MINISTER,
  MINISTRY_CELLS_HAT_HUB,
  MINISTRY_CELLS_HAT_WSF_COMMAND,
} from '@church-hub/shared-types';
import { useActiveServiceUnit, volunteerSwitchableUnitIds } from '@/lib/active-service-unit';
import { serviceUnitIdFromPath } from '@/lib/oversight-nav';
import { FormSelect } from '@/components/ui/form-select';
import { cn } from '@/lib/utils';

const CHURCH_VALUE = '__church__';

function ministryHatIdFromPath(pathname: string): string | null {
  if (pathname.startsWith('/dashboard/wsf')) return MINISTRY_CELLS_HAT_WSF_COMMAND;
  if (pathname.startsWith('/dashboard/ministry-cells')) return MINISTRY_CELLS_HAT_HUB;
  if (pathname.startsWith('/dashboard/cell-minister')) return MINISTRY_CELLS_HAT_CELL_MINISTER;
  return null;
}

export function ServiceUnitSwitcher({
  isChurchStaff,
  unitAdminUnitIds,
  unitDeputyUnitIds,
  workforceLeaderUnitIds,
  establishmentLeaderUnitIds,
  otherServiceUnitIds,
  ministryCellsHatIds = [],
}: {
  isChurchStaff: boolean;
  unitAdminUnitIds: string[];
  unitDeputyUnitIds: string[];
  workforceLeaderUnitIds: string[];
  establishmentLeaderUnitIds: string[];
  otherServiceUnitIds: string[];
  ministryCellsHatIds?: string[];
}) {
  const pathname = usePathname();
  const {
    staffSidebarMode,
    activeUnitId,
    allActiveUnits,
    selectChurchStaffHome,
    selectActiveUnit,
  } = useActiveServiceUnit();

  const volunteerIds = useMemo(
    () =>
      volunteerSwitchableUnitIds({
        unitAdminUnitIds,
        unitDeputyUnitIds,
        workforceLeaderUnitIds,
        establishmentLeaderUnitIds,
        otherServiceUnitIds,
        ministryCellsHatIds,
      }),
    [
      unitAdminUnitIds,
      unitDeputyUnitIds,
      workforceLeaderUnitIds,
      establishmentLeaderUnitIds,
      otherServiceUnitIds,
      ministryCellsHatIds,
    ],
  );

  const volunteerUnits = useMemo(
    () => allActiveUnits.filter((unit) => volunteerIds.includes(unit.id)),
    [allActiveUnits, volunteerIds],
  );

  const showForStaff = isChurchStaff && allActiveUnits.length > 0;
  const showForVolunteer = !isChurchStaff && volunteerUnits.length > 1;
  if (!showForStaff && !showForVolunteer) return null;

  const pathUnitId = serviceUnitIdFromPath(pathname);
  const pathHatId = ministryHatIdFromPath(pathname);

  let value = '';
  if (isChurchStaff) {
    if (staffSidebarMode === 'church' && !pathUnitId && !pathname.startsWith('/dashboard/workforce')) {
      value = CHURCH_VALUE;
    } else if (activeUnitId && allActiveUnits.some((u) => u.id === activeUnitId)) {
      value = activeUnitId;
    } else if (pathUnitId) {
      value = pathUnitId;
    } else {
      value = CHURCH_VALUE;
    }
  } else if (activeUnitId && volunteerUnits.some((u) => u.id === activeUnitId)) {
    value = activeUnitId;
  } else if (pathHatId && volunteerUnits.some((u) => u.id === pathHatId)) {
    value = pathHatId;
  } else if (pathUnitId && volunteerUnits.some((u) => u.id === pathUnitId)) {
    value = pathUnitId;
  } else {
    value = volunteerUnits[0]?.id ?? '';
  }

  const options = isChurchStaff ? allActiveUnits : volunteerUnits;

  return (
    <FormSelect
      aria-label="Switch service unit"
      className={cn(
        'h-9 max-w-[5.5rem] shrink-0 border-border/80 bg-muted/40 px-2 font-sans text-[11px] font-semibold tracking-tight text-foreground shadow-none',
        'sm:h-10 sm:max-w-[10rem] sm:text-xs md:max-w-[14rem]',
      )}
      value={value}
      onChange={(event) => {
        const next = event.target.value;
        if (isChurchStaff && next === CHURCH_VALUE) {
          selectChurchStaffHome();
          return;
        }
        const unit = options.find((u) => u.id === next);
        if (unit) selectActiveUnit(unit);
      }}
    >
      {isChurchStaff ? <option value={CHURCH_VALUE}>All church</option> : null}
      {!isChurchStaff && !value ? <option value="">Units</option> : null}
      {options.map((unit) => (
        <option key={unit.id} value={unit.id}>
          {unit.name}
        </option>
      ))}
    </FormSelect>
  );
}