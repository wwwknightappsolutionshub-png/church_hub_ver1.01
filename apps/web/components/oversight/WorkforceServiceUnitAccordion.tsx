'use client';

import { useCallback, useState } from 'react';
import { WorkforceReports } from '@/components/oversight/WorkforceReports';
import { WorkforceReportPanelErrorBoundary } from '@/components/oversight/WorkforceReportPanelErrorBoundary';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { isChurchAdminRole, isPastorRole } from '@/lib/session-role';

const PANELS = [
  { id: 'su-attendance', title: 'Sunday attendance', section: 'attendance' as const, narrowView: 'rollup' as const },
  { id: 'su-reports', title: 'Monthly meeting reports', section: 'meeting-reports' as const },
  { id: 'su-growth', title: 'Unit growth', section: 'analytics' as const, narrowView: 'unit-growth' as const },
  { id: 'su-church-growth', title: 'Church growth', section: 'analytics' as const, narrowView: 'church-growth' as const },
  { id: 'su-detail', title: 'Detail', section: 'attendance' as const, narrowView: 'detail' as const },
];

export function WorkforceServiceUnitAccordion() {
  const { userRoles } = useModuleAccess();
  const churchStaffReporting =
    isPastorRole(userRoles) || isChurchAdminRole(userRoles);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const handleToggle = useCallback((panelId: string, event: React.SyntheticEvent<HTMLDetailsElement>) => {
    // Read synchronously — event.currentTarget is null inside a deferred setState updater.
    const details = event.currentTarget;
    const isOpen = details?.open ?? false;
    setOpen((prev) => ({ ...prev, [panelId]: isOpen }));
  }, []);

  if (!churchStaffReporting) {
    return null;
  }

  return (
    <section className="space-y-2">
      <p className="text-sm text-muted-foreground">Church-wide service units — expand a section for chart and table.</p>
      {PANELS.map((panel) => (
        <details
          key={panel.id}
          className="group rounded-lg border border-border bg-card"
          onToggle={(event) => handleToggle(panel.id, event)}
        >
          <summary className="cursor-pointer px-4 py-3 font-medium marker:content-none list-none [&::-webkit-details-marker]:hidden">
            {panel.title}
          </summary>
          <div className="border-t px-4 py-4">
            {open[panel.id] ? (
              <WorkforceReportPanelErrorBoundary panelTitle={panel.title}>
                <WorkforceReports
                  section={panel.section}
                  apiPrefix="admin"
                  narrowView={'narrowView' in panel ? panel.narrowView : undefined}
                />
              </WorkforceReportPanelErrorBoundary>
            ) : null}
          </div>
        </details>
      ))}
    </section>
  );
}