import { CHURCH_TENANT_MODULE_IDS } from '@church-hub/shared-types';

export const PLATFORM_MODULE_GROUPS: {
  title: string;
  ids: (typeof CHURCH_TENANT_MODULE_IDS)[number][];
}[] = [
  {
    title: 'Community modules',
    ids: [
      'lounge',
      'prayerHub',
      'testimonyHub',
      'devotionalHub',
      'wisdom365Plus',
      'outreach',
      'youthHub',
      'kingdomKonnect',
      'spirify',
      'sermonNote',
      'suggestions',
      'followUp',
      'ministryCells',
      'serviceUnitHub',
      'myProfile',
      'settings',
    ],
  },
  {
    title: 'Leadership modules',
    ids: [
      'staffOverview',
      'churchLanding',
      'communitySupport',
      'mentors',
      'membership',
      'churchStaff',
      'busMinistry',
      'communicationsHub',
    ],
  },
];

export const PLATFORM_DEPT_MODULE_CODES = [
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

export const PLATFORM_DEPT_MODULE_LABELS: Record<(typeof PLATFORM_DEPT_MODULE_CODES)[number], string> = {
  MEDICAL: 'Medical',
  MEDIA: 'Media',
  CHILDREN: "Children's Church Teachers",
  CHOIR: 'Choir',
  PRAYER: 'Prayer Squad',
  USHERING: 'Ushering',
  EVANGELISM: 'Harvesters Squad',
  YOUTH: 'Youth Ministry',
  TEENS: "Teens' Church",
  PROTOCOL: 'Protocol',
};

export const PLATFORM_DEPT_TABS: Record<(typeof PLATFORM_DEPT_MODULE_CODES)[number], string[]> = {
  MEDICAL: ['dashboard', 'attendance', 'schedules', 'assignments', 'reports', 'inventory', 'resources', 'messages', 'special'],
  MEDIA: ['dashboard', 'attendance', 'schedules', 'assignments', 'reports', 'inventory', 'resources', 'tasks', 'messages', 'special'],
  CHILDREN: ['dashboard', 'children-list', 'children-parents', 'children-teachers', 'children-birthdays', 'children-roster', 'children-curriculum', 'children-reports', 'children-checkin', 'children-sunday-report', 'reports', 'resources', 'messages'],
  CHOIR: ['dashboard', 'choir-roster', 'choir-library', 'choir-planning', 'choir-attendance', 'choir-talent', 'reports', 'feedbacks', 'resources', 'messages'],
  PRAYER: ['dashboard', 'prayer-assignments', 'prayer-schedule', 'prayer-intake', 'prayer-progress', 'prayer-scripture', 'reports', 'resources', 'messages'],
  USHERING: ['dashboard', 'attendance', 'schedules', 'assignments', 'reports', 'resources', 'messages'],
  EVANGELISM: ['dashboard', 'attendance', 'schedules', 'assignments', 'reports', 'resources', 'messages'],
  YOUTH: ['dashboard', 'attendance', 'schedules', 'assignments', 'reports', 'resources', 'messages'],
  TEENS: ['dashboard', 'attendance', 'schedules', 'assignments', 'reports', 'resources', 'messages'],
  PROTOCOL: ['dashboard', 'attendance', 'schedules', 'assignments', 'reports', 'resources', 'messages'],
};