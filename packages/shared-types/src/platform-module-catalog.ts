import {
  CHURCH_TENANT_MODULE_IDS,
  CHURCH_TENANT_MODULE_LABELS,
  type ChurchTenantModuleId,
  type ChurchTenantModulesMap,
} from './tenant-modules';
import { DELEGABLE_DASHBOARD_MODULES } from './delegable-modules';
import {
  DEFAULT_DEPARTMENT_TABS,
  DEPARTMENT_MODULE_CODES,
  DEPARTMENT_MODULE_LABELS,
  departmentTabLabel,
  type DepartmentCatalogCode,
} from './department-tab-catalog';

/**
 * Platform provider module table.
 *
 * This list is built from the tenant-module flags, the delegable dashboard
 * routes, the department component catalog, and the discipleship classes.
 * A new module or component shows up here only when it is added to one of
 * those sources. Do not keep a second hand-written copy of this table.
 */
export type PlatformCatalogKind = 'module' | 'component';

export type CatalogDepartmentSettings = {
  enabledModules?: Partial<Record<string, boolean>>;
  tabs?: Partial<Record<string, Record<string, boolean>>>;
};

export type PlatformCatalogRow = {
  id: string;
  kind: PlatformCatalogKind;
  label: string;
  group: 'Community' | 'Leadership' | 'Departments';
  /** Church-wide switch that must be on before this row is available. */
  tenantModuleId: ChurchTenantModuleId;
  /** Set when this row is a department or one of its tabs. */
  departmentCode?: DepartmentCatalogCode;
  departmentTabId?: string;
  /** Per-person or unit grant target, when this row can be delegated that way. */
  grantKey?: string;
  /** Module or department this component belongs to. */
  parentLabel?: string;
  /**
   * module: this row has its own church-wide switch.
   * parent-module: access follows that parent switch.
   * department: access follows the department settings for this church.
   */
  control: 'module' | 'parent-module' | 'department';
  controlLabel: string;
};

/** Classes inside Discipleship. The sidebar and the platform table both read this list. */
export const DISCIPLESHIP_CLASS_SECTIONS = [
  { id: 'winning-foundation', label: 'Winning Foundation', code: 'WINNING_FOUNDATION' },
  { id: 'baptism', label: 'Baptism', code: 'BAPTISM' },
  { id: 'bcc', label: 'BCC', code: 'BCC' },
  { id: 'ldc', label: 'LDC', code: 'LDC' },
  { id: 'lcc', label: 'LCC', code: 'LCC' },
] as const;

const LEADERSHIP = new Set<ChurchTenantModuleId>([
  'staffOverview',
  'churchLanding',
  'communitySupport',
  'mentors',
  'membership',
  'churchStaff',
  'busMinistry',
  'communicationsHub',
]);

/** The grant route that represents the module itself. Other routes under the same flag are components. */
const PRIMARY_GRANT_KEY: Partial<Record<ChurchTenantModuleId, string>> = {
  lounge: '/dashboard/lounge',
  prayerHub: '/dashboard/prayer-hub',
  testimonyHub: '/dashboard/testimony-hub',
  devotionalHub: '/dashboard/devotional-hub',
  wisdom365Plus: '/dashboard/wisdom365',
  outreach: '/dashboard/outreach',
  youthHub: '/dashboard/youth',
  kingdomKonnect: '/dashboard/business',
  spirify: '/dashboard/spirify',
  followUp: '/dashboard/establishment',
  serviceUnitHub: '/dashboard/service-units',
  myProfile: '/dashboard/profile',
  churchLanding: '/dashboard/church-landing',
  communitySupport: '/dashboard/community-support',
  mentors: '/dashboard/mentors',
  membership: '/dashboard/membership',
  chopAttendance: '/dashboard/chop-attendance',
  discipleship: '/dashboard/discipleship',
  busMinistry: '/dashboard/bus',
  communicationsHub: '/dashboard/communications',
  sermonNote: '/dashboard/sermon-notes',
  ministryCells: '/dashboard/ministry-cells',
  suggestions: '/dashboard/suggestions',
};

function groupFor(id: ChurchTenantModuleId): 'Community' | 'Leadership' {
  return LEADERSHIP.has(id) ? 'Leadership' : 'Community';
}

export function buildPlatformModuleCatalog(): PlatformCatalogRow[] {
  const rows: PlatformCatalogRow[] = [];

  for (const tenantModuleId of CHURCH_TENANT_MODULE_IDS) {
    const group = groupFor(tenantModuleId);
    const moduleLabel = CHURCH_TENANT_MODULE_LABELS[tenantModuleId];
    rows.push({
      id: `module:${tenantModuleId}`,
      kind: 'module',
      label: moduleLabel,
      group,
      tenantModuleId,
      grantKey: PRIMARY_GRANT_KEY[tenantModuleId],
      control: 'module',
      controlLabel: 'Own switch',
    });

    for (const route of DELEGABLE_DASHBOARD_MODULES) {
      if (route.tenantModuleId !== tenantModuleId) continue;
      if (route.key === PRIMARY_GRANT_KEY[tenantModuleId]) continue;
      rows.push({
        id: `grant:${route.key}`,
        kind: 'component',
        label: route.label,
        group,
        tenantModuleId,
        grantKey: route.key,
        parentLabel: moduleLabel,
        control: 'parent-module',
        controlLabel: moduleLabel,
      });
    }

    if (tenantModuleId === 'discipleship') {
      for (const course of DISCIPLESHIP_CLASS_SECTIONS) {
        rows.push({
          id: `discipleship:${course.id}`,
          kind: 'component',
          label: course.label,
          group,
          tenantModuleId,
          parentLabel: moduleLabel,
          control: 'parent-module',
          controlLabel: moduleLabel,
        });
      }
    }

    if (tenantModuleId === 'serviceUnitHub') {
      for (const code of DEPARTMENT_MODULE_CODES) {
        const deptLabel = DEPARTMENT_MODULE_LABELS[code];
        rows.push({
          id: `dept:${code}`,
          kind: 'component',
          label: deptLabel,
          group: 'Departments',
          tenantModuleId,
          departmentCode: code,
          parentLabel: moduleLabel,
          control: 'department',
          controlLabel: 'Department switch',
        });
        for (const tabId of DEFAULT_DEPARTMENT_TABS[code]) {
          rows.push({
            id: `dept:${code}:${tabId}`,
            kind: 'component',
            label: departmentTabLabel(code, tabId),
            group: 'Departments',
            tenantModuleId,
            departmentCode: code,
            departmentTabId: tabId,
            parentLabel: deptLabel,
            control: 'department',
            controlLabel: deptLabel,
          });
        }
      }
    }
  }

  return rows;
}

export const PLATFORM_MODULE_CATALOG: PlatformCatalogRow[] = buildPlatformModuleCatalog();

/** Editor grouping — same ids as `CHURCH_TENANT_MODULE_IDS`, split by leadership flag (no hand-maintained list). */
export const PLATFORM_MODULE_GROUPS: {
  title: string;
  ids: ChurchTenantModuleId[];
}[] = [
  {
    title: 'Community modules',
    ids: CHURCH_TENANT_MODULE_IDS.filter((id) => !LEADERSHIP.has(id)),
  },
  {
    title: 'Leadership modules',
    ids: CHURCH_TENANT_MODULE_IDS.filter((id) => LEADERSHIP.has(id)),
  },
];

/** Whether this church currently has the module or component available. */
export function isPlatformCatalogRowEnabled(
  row: PlatformCatalogRow,
  modules: ChurchTenantModulesMap | undefined,
  department?: CatalogDepartmentSettings,
): boolean {
  if (!modules || modules[row.tenantModuleId] === false) return false;
  if (row.departmentCode && department?.enabledModules?.[row.departmentCode] === false) return false;
  if (
    row.departmentCode &&
    row.departmentTabId &&
    department?.tabs?.[row.departmentCode]?.[row.departmentTabId] === false
  ) {
    return false;
  }
  return true;
}
