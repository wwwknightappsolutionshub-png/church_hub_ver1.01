'use client';

import { WorkforceReports } from '@/components/oversight/WorkforceReports';
import { WorkforceReportPanelErrorBoundary } from '@/components/oversight/WorkforceReportPanelErrorBoundary';
import {
  SERVICE_UNIT_REPORTING_TABS,
  type ServiceUnitReportingTabId,
} from '@/lib/service-unit-reporting-tabs';

export function ServiceUnitReportingPanel({ activeTabId }: { activeTabId: ServiceUnitReportingTabId }) {
  const panel = SERVICE_UNIT_REPORTING_TABS.find((t) => t.id === activeTabId);
  if (!panel) return null;

  return (
    <WorkforceReportPanelErrorBoundary panelTitle={panel.label}>
      <WorkforceReports
        section={panel.section}
        apiPrefix="admin"
        narrowView={'narrowView' in panel ? panel.narrowView : undefined}
      />
    </WorkforceReportPanelErrorBoundary>
  );
}