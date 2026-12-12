import {
  DEFAULT_DEPARTMENT_TABS,
  DEPARTMENT_MODULE_CODES,
  departmentTabLabel,
  PLATFORM_MODULE_GROUPS,
  type DepartmentCatalogCode,
} from '@church-hub/shared-types';

export { PLATFORM_MODULE_GROUPS };

export const PLATFORM_DEPT_MODULE_CODES = DEPARTMENT_MODULE_CODES;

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

export const PLATFORM_DEPT_TABS: Record<DepartmentCatalogCode, readonly string[]> = DEFAULT_DEPARTMENT_TABS;

export { departmentTabLabel };