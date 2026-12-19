/** Department experiences a tenant can open, and the components inside each one. */
export const DEPARTMENT_MODULE_CODES = [
  'MEDICAL',
  'MEDIA',
  'CHILDREN',
  'CHOIR',
  'PRAYER',
  'USHERING',
  'EVANGELISM',
  'YOUTH',
  'TEENS',
  'PROTOCOL',
] as const;

export type DepartmentCatalogCode = (typeof DEPARTMENT_MODULE_CODES)[number];

export const DEPARTMENT_MODULE_LABELS: Record<DepartmentCatalogCode, string> = {
  MEDICAL: 'Medical',
  MEDIA: 'Media',
  CHILDREN: "Children's Church",
  CHOIR: 'Choir',
  PRAYER: 'Prayer Squad',
  USHERING: 'Ushering',
  EVANGELISM: 'Harvesters Squad',
  YOUTH: 'Youth Ministry',
  TEENS: "Teens' Church",
  PROTOCOL: 'Protocol',
};

/**
 * Must stay aligned with the department workspace nav and
 * `enabledTabsForDepartment` filtering. A tab missing here cannot be
 * delegated from the platform module dashboard.
 */
export const DEFAULT_DEPARTMENT_TABS: Record<DepartmentCatalogCode, readonly string[]> = {
  MEDICAL: ['dashboard', 'attendance', 'schedules', 'assignments', 'reports', 'feedbacks', 'inventory', 'resources', 'messages', 'special'],
  MEDIA: ['dashboard', 'attendance', 'schedules', 'assignments', 'reports', 'feedbacks', 'inventory', 'resources', 'tasks', 'messages', 'special'],
  CHILDREN: ['dashboard', 'children-list', 'children-parents', 'children-teachers', 'children-birthdays', 'children-roster', 'children-curriculum', 'children-reports', 'children-checkin', 'children-sunday-report', 'children-classes', 'reports', 'feedbacks', 'resources', 'messages'],
  CHOIR: ['dashboard', 'choir-roster', 'choir-library', 'choir-planning', 'choir-attendance', 'choir-talent', 'reports', 'feedbacks', 'resources', 'messages'],
  PRAYER: ['dashboard', 'prayer-assignments', 'prayer-schedule', 'prayer-intake', 'prayer-progress', 'prayer-scripture', 'reports', 'feedbacks', 'resources', 'messages'],
  USHERING: ['dashboard', 'attendance', 'schedules', 'assignments', 'reports', 'feedbacks', 'resources', 'messages'],
  EVANGELISM: ['dashboard', 'attendance', 'schedules', 'assignments', 'reports', 'feedbacks', 'resources', 'messages'],
  YOUTH: ['dashboard', 'attendance', 'schedules', 'assignments', 'reports', 'feedbacks', 'resources', 'messages'],
  TEENS: ['dashboard', 'attendance', 'schedules', 'assignments', 'reports', 'feedbacks', 'resources', 'messages'],
  PROTOCOL: ['dashboard', 'attendance', 'schedules', 'assignments', 'reports', 'feedbacks', 'resources', 'messages'],
};

const TAB_LABELS: Record<string, string> = {
  dashboard: 'Home',
  attendance: 'Attendance',
  schedules: 'Schedule',
  assignments: 'Assignments',
  inventory: 'Inventory',
  resources: 'Library',
  tasks: 'Projects',
  reports: 'Reports',
  feedbacks: 'Feedbacks',
  messages: 'Forum',
  'choir-roster': 'Roster',
  'choir-library': 'Song library',
  'choir-planning': 'Planning',
  'choir-attendance': 'Attendance',
  'choir-talent': 'Talent',
  'prayer-assignments': 'Assignment board',
  'prayer-schedule': 'Prayer schedule',
  'prayer-intake': 'Request intake',
  'prayer-progress': 'Progress',
  'prayer-scripture': 'Scripture guide',
  'children-list': 'Children',
  'children-parents': 'Parents',
  'children-teachers': 'Teachers',
  'children-birthdays': 'Birthdays',
  'children-roster': 'Duty roster',
  'children-curriculum': 'Curriculum',
  'children-reports': 'Class reporting',
  'children-checkin': 'Check-in',
  'children-sunday-report': 'Sunday report',
  'children-classes': 'Classes',
};

export function departmentTabLabel(code: string, tabId: string): string {
  if (tabId === 'special' && code === 'MEDICAL') return 'Incidents';
  if (tabId === 'special' && code === 'MEDIA') return 'Skills';
  return TAB_LABELS[tabId] ?? tabId;
}
