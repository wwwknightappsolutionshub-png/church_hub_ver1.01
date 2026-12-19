import {
  CHURCH_TENANT_MODULE_IDS,
  DEFAULT_DEPARTMENT_TABS,
  DEPARTMENT_MODULE_CODES,
  DELEGABLE_DASHBOARD_MODULES,
  DISCIPLESHIP_CLASS_SECTIONS,
  PLATFORM_MODULE_CATALOG,
  PLATFORM_MODULE_GROUPS,
  defaultTenantModules,
  isPlatformCatalogRowEnabled,
} from '@church-hub/shared-types';

const CHURCH_WIDE_ONLY = new Set(['settings', 'staffOverview', 'churchStaff']);

describe('platform module catalog', () => {
  it('lists every tenant department component the workspace can open', () => {
    for (const code of DEPARTMENT_MODULE_CODES) {
      expect(DEFAULT_DEPARTMENT_TABS[code]).toEqual(expect.arrayContaining(['dashboard', 'feedbacks']));
    }
    expect(DEFAULT_DEPARTMENT_TABS.CHILDREN).toEqual(expect.arrayContaining(['children-classes']));
    expect(DEFAULT_DEPARTMENT_TABS.MEDIA).toEqual(expect.arrayContaining(['tasks', 'inventory']));
    expect(DEFAULT_DEPARTMENT_TABS.MEDICAL).toEqual(expect.arrayContaining(['inventory', 'special']));
  });

  it('keeps tenant editor groups in sync with church module ids', () => {
    const grouped = PLATFORM_MODULE_GROUPS.flatMap((g) => g.ids);
    expect(grouped.length).toBe(CHURCH_TENANT_MODULE_IDS.length);
    expect(new Set(grouped)).toEqual(new Set(CHURCH_TENANT_MODULE_IDS));
  });

  it('puts every module, grant route, and department component on the platform module table', () => {
    for (const id of CHURCH_TENANT_MODULE_IDS) {
      expect(PLATFORM_MODULE_CATALOG.some((row) => row.kind === 'module' && row.tenantModuleId === id)).toBe(
        true,
      );
    }
    for (const route of DELEGABLE_DASHBOARD_MODULES) {
      expect(PLATFORM_MODULE_CATALOG.some((row) => row.grantKey === route.key)).toBe(true);
    }
    for (const code of DEPARTMENT_MODULE_CODES) {
      expect(PLATFORM_MODULE_CATALOG.some((row) => row.departmentCode === code && !row.departmentTabId)).toBe(
        true,
      );
      for (const tabId of DEFAULT_DEPARTMENT_TABS[code]) {
        expect(
          PLATFORM_MODULE_CATALOG.some((row) => row.departmentCode === code && row.departmentTabId === tabId),
        ).toBe(true);
      }
    }
    for (const section of DISCIPLESHIP_CLASS_SECTIONS) {
      expect(
        PLATFORM_MODULE_CATALOG.some(
          (row) => row.id === `discipleship:${section.id}` && row.label === section.label,
        ),
      ).toBe(true);
    }
    for (const row of PLATFORM_MODULE_CATALOG) {
      if (!row.grantKey) continue;
      expect(DELEGABLE_DASHBOARD_MODULES.some((route) => route.key === row.grantKey)).toBe(true);
    }
  });

  it('turns a component off when its parent module or department switch is off', () => {
    const modules = defaultTenantModules();
    const analytics = PLATFORM_MODULE_CATALOG.find((row) => row.grantKey === '/dashboard/analytics');
    const medical = PLATFORM_MODULE_CATALOG.find((row) => row.id === 'dept:MEDICAL');
    const feedbacks = PLATFORM_MODULE_CATALOG.find((row) => row.id === 'dept:MEDICAL:feedbacks');
    expect(analytics && medical && feedbacks).toBeTruthy();
    modules.membership = false;
    expect(isPlatformCatalogRowEnabled(analytics!, modules)).toBe(false);
    modules.membership = true;
    modules.serviceUnitHub = false;
    expect(isPlatformCatalogRowEnabled(medical!, modules)).toBe(false);
    expect(isPlatformCatalogRowEnabled(feedbacks!, modules)).toBe(false);
    modules.serviceUnitHub = true;
    expect(
      isPlatformCatalogRowEnabled(feedbacks!, modules, {
        enabledModules: { MEDICAL: false },
      }),
    ).toBe(false);
    expect(
      isPlatformCatalogRowEnabled(medical!, modules, {
        enabledModules: { MEDICAL: true },
        tabs: { MEDICAL: { feedbacks: false } },
      }),
    ).toBe(true);
    expect(
      isPlatformCatalogRowEnabled(feedbacks!, modules, {
        enabledModules: { MEDICAL: true },
        tabs: { MEDICAL: { feedbacks: false } },
      }),
    ).toBe(false);
  });

  it('covers every church module with either a grant route or a church-wide switch', () => {
    const delegated = new Set(
      DELEGABLE_DASHBOARD_MODULES.map((row) => row.tenantModuleId).filter(Boolean),
    );
    const missing = CHURCH_TENANT_MODULE_IDS.filter(
      (id) => !delegated.has(id) && !CHURCH_WIDE_ONLY.has(id),
    );
    expect(missing).toEqual([]);
  });
});
