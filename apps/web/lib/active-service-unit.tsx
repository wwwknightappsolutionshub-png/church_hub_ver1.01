'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  defaultRouteForUnitActAs,
  isWorkforceOversightUnitName,
} from '@/lib/unit-menu-profile';
import { serviceUnitIdFromPath } from '@/lib/oversight-nav';
import { isUuid } from '@/lib/security/uuid';

export type StaffSidebarMode = 'church' | 'unit';

const ACTIVE_UNIT_STORAGE_KEY = 'churchhub.activeServiceUnitId';
const STAFF_SIDEBAR_MODE_KEY = 'churchhub.staffSidebarMode';

export type ServiceUnitOption = { id: string; name: string };

/** Synthetic switcher entry — not a `service_units` row. */
export const CELL_MINISTER_SWITCHER_VALUE = '__cell_minister_workspace__';
export const CELL_MINISTER_SWITCHER_LABEL = 'WSF / Cell Minister';

export function cellMinisterSwitcherOption(): ServiceUnitOption {
  return { id: CELL_MINISTER_SWITCHER_VALUE, name: CELL_MINISTER_SWITCHER_LABEL };
}

export function isCellMinisterSwitcherId(id: string | null | undefined): boolean {
  return id === CELL_MINISTER_SWITCHER_VALUE;
}

type ActiveServiceUnitContextValue = {
  staffSidebarMode: StaffSidebarMode;
  activeUnitId: string | null;
  unitsById: Record<string, ServiceUnitOption>;
  allActiveUnits: ServiceUnitOption[];
  selectChurchStaffHome: () => void;
  selectActiveUnit: (unit: ServiceUnitOption) => void;
};

const ActiveServiceUnitContext = createContext<ActiveServiceUnitContextValue | null>(null);

function readStaffMode(): StaffSidebarMode {
  if (typeof window === 'undefined') return 'church';
  try {
    const raw = localStorage.getItem(STAFF_SIDEBAR_MODE_KEY);
    return raw === 'unit' ? 'unit' : 'church';
  } catch {
    return 'church';
  }
}

function readStoredUnitId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ACTIVE_UNIT_STORAGE_KEY);
    if (raw === CELL_MINISTER_SWITCHER_VALUE) return raw;
    return raw && isUuid(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function ActiveServiceUnitProvider({
  children,
  isChurchStaff,
  units,
  allowedUnitIds,
  includeCellMinisterWorkspace = false,
}: {
  children: ReactNode;
  isChurchStaff: boolean;
  units: ServiceUnitOption[];
  /** Unit ids the user may sync/navigate to (all tenant units for staff; assigned units for volunteers). */
  allowedUnitIds: ReadonlySet<string>;
  /** Volunteers who lead or deputise a WSF cell branch. */
  includeCellMinisterWorkspace?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [staffSidebarMode, setStaffSidebarMode] = useState<StaffSidebarMode>('church');
  const [activeUnitId, setActiveUnitId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const visibleUnits = useMemo(() => {
    const base = units.filter((unit) => allowedUnitIds.has(unit.id));
    if (
      includeCellMinisterWorkspace &&
      allowedUnitIds.has(CELL_MINISTER_SWITCHER_VALUE) &&
      !base.some((u) => u.id === CELL_MINISTER_SWITCHER_VALUE)
    ) {
      return [...base, cellMinisterSwitcherOption()];
    }
    return base;
  }, [units, allowedUnitIds, includeCellMinisterWorkspace]);

  const unitsById = useMemo(() => {
    const map: Record<string, ServiceUnitOption> = {};
    for (const unit of visibleUnits) map[unit.id] = unit;
    return map;
  }, [visibleUnits]);

  const isAllowed = useCallback(
    (unitId: string | null) => {
      if (!unitId) return false;
      if (isCellMinisterSwitcherId(unitId)) {
        return includeCellMinisterWorkspace && allowedUnitIds.has(unitId);
      }
      if (!isUuid(unitId)) return false;
      return allowedUnitIds.has(unitId);
    },
    [allowedUnitIds, includeCellMinisterWorkspace],
  );

  useEffect(() => {
    const stored = readStoredUnitId();
    setStaffSidebarMode(readStaffMode());
    setActiveUnitId(stored && isAllowed(stored) ? stored : null);
    setHydrated(true);
  }, [isAllowed]);

  useEffect(() => {
    if (!hydrated) return;
    const pathUnitId = serviceUnitIdFromPath(pathname);
    if (pathUnitId && isAllowed(pathUnitId)) {
      setActiveUnitId(pathUnitId);
      if (isChurchStaff) setStaffSidebarMode('unit');
      return;
    }
    if (isChurchStaff && pathname.startsWith('/dashboard/workforce')) {
      const workforceUnit = visibleUnits.find((u) => isWorkforceOversightUnitName(u.name));
      if (workforceUnit) {
        setActiveUnitId(workforceUnit.id);
        setStaffSidebarMode('unit');
      }
      return;
    }
    if (isChurchStaff && pathname === '/dashboard') {
      setStaffSidebarMode('church');
      setActiveUnitId(null);
      try {
        localStorage.setItem(STAFF_SIDEBAR_MODE_KEY, 'church');
        localStorage.removeItem(ACTIVE_UNIT_STORAGE_KEY);
      } catch {
        /* ignore */
      }
    }
    if (
      includeCellMinisterWorkspace &&
      (pathname.startsWith('/dashboard/cell-minister') || pathname.startsWith('/dashboard/wsf'))
    ) {
      setActiveUnitId(CELL_MINISTER_SWITCHER_VALUE);
      if (!isChurchStaff) {
        try {
          localStorage.setItem(ACTIVE_UNIT_STORAGE_KEY, CELL_MINISTER_SWITCHER_VALUE);
        } catch {
          /* ignore */
        }
      }
    }
  }, [pathname, hydrated, isChurchStaff, visibleUnits, isAllowed, includeCellMinisterWorkspace]);

  const persist = useCallback((mode: StaffSidebarMode, unitId: string | null) => {
    try {
      localStorage.setItem(STAFF_SIDEBAR_MODE_KEY, mode);
      if (unitId && (isUuid(unitId) || isCellMinisterSwitcherId(unitId))) {
        localStorage.setItem(ACTIVE_UNIT_STORAGE_KEY, unitId);
      } else localStorage.removeItem(ACTIVE_UNIT_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const selectChurchStaffHome = useCallback(() => {
    setStaffSidebarMode('church');
    setActiveUnitId(null);
    persist('church', null);
    router.push('/dashboard');
  }, [persist, router]);

  const selectActiveUnit = useCallback(
    (unit: ServiceUnitOption) => {
      if (!isAllowed(unit.id)) return;
      setActiveUnitId(unit.id);
      if (isChurchStaff) {
        setStaffSidebarMode('unit');
        persist('unit', unit.id);
      } else {
        try {
          localStorage.setItem(ACTIVE_UNIT_STORAGE_KEY, unit.id);
        } catch {
          /* ignore */
        }
      }
      if (isCellMinisterSwitcherId(unit.id)) {
        router.push('/dashboard/cell-minister');
        return;
      }
      router.push(defaultRouteForUnitActAs(unit.id, unit.name));
    },
    [isChurchStaff, persist, router, isAllowed],
  );

  const value = useMemo(
    () => ({
      staffSidebarMode,
      activeUnitId: activeUnitId && isAllowed(activeUnitId) ? activeUnitId : null,
      unitsById,
      allActiveUnits: isChurchStaff ? visibleUnits : visibleUnits,
      selectChurchStaffHome,
      selectActiveUnit,
    }),
    [
      staffSidebarMode,
      activeUnitId,
      unitsById,
      visibleUnits,
      isChurchStaff,
      selectChurchStaffHome,
      selectActiveUnit,
      isAllowed,
    ],
  );

  return (
    <ActiveServiceUnitContext.Provider value={value}>{children}</ActiveServiceUnitContext.Provider>
  );
}

export function useActiveServiceUnit(): ActiveServiceUnitContextValue {
  const ctx = useContext(ActiveServiceUnitContext);
  if (!ctx) {
    throw new Error('useActiveServiceUnit must be used within ActiveServiceUnitProvider');
  }
  return ctx;
}

/** Volunteer / leader units that participate in the multi-unit switcher. */
export function volunteerSwitchableUnitIds(input: {
  unitAdminUnitIds: string[];
  unitDeputyUnitIds: string[];
  workforceLeaderUnitIds: string[];
  establishmentLeaderUnitIds: string[];
  otherServiceUnitIds: string[];
  isCellBranchWorkspaceUser?: boolean;
}): string[] {
  return [
    ...new Set([
      ...input.unitAdminUnitIds,
      ...input.unitDeputyUnitIds,
      ...input.workforceLeaderUnitIds,
      ...input.establishmentLeaderUnitIds,
      ...input.otherServiceUnitIds,
      ...(input.isCellBranchWorkspaceUser ? [CELL_MINISTER_SWITCHER_VALUE] : []),
    ]),
  ];
}