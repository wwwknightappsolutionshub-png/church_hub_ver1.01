export const SERVICE_UNIT_REPORTING_TABS = [
  {
    id: 'sunday-attendance',
    label: 'Sunday Attendance',
    section: 'attendance' as const,
    narrowView: 'rollup' as const,
  },
  {
    id: 'monthly-reports',
    label: 'Monthly Reports',
    section: 'meeting-reports' as const,
  },
  {
    id: 'unit-growth',
    label: 'Unit Growth',
    section: 'analytics' as const,
    narrowView: 'unit-growth' as const,
  },
  {
    id: 'church-growth',
    label: 'Church Growth',
    section: 'analytics' as const,
    narrowView: 'church-growth' as const,
  },
  {
    id: 'aggregate-attendance',
    label: 'Aggregate Attendance',
    section: 'attendance' as const,
    narrowView: 'detail' as const,
  },
] as const;

export type ServiceUnitReportingTabId = (typeof SERVICE_UNIT_REPORTING_TABS)[number]['id'];

export function isServiceUnitReportingTabId(value: string): value is ServiceUnitReportingTabId {
  return SERVICE_UNIT_REPORTING_TABS.some((tab) => tab.id === value);
}