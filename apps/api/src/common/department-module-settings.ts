import { DEFAULT_DEPARTMENT_TABS as SHARED_DEPARTMENT_TABS } from '@church-hub/shared-types';
import { DEPT_MODULE_CODES } from '../../prisma/dept-module-catalog';

type SettingsObject = Record<string, unknown>;

export type DepartmentModuleCode = (typeof DEPT_MODULE_CODES)[number];

export type DepartmentModuleSettings = {
  enabledModules: Partial<Record<DepartmentModuleCode, boolean>>;
  tabs: Partial<Record<DepartmentModuleCode, Record<string, boolean>>>;
};

export const DEFAULT_DEPARTMENT_TABS = SHARED_DEPARTMENT_TABS as Record<
  DepartmentModuleCode,
  readonly string[]
>;

function asObject(value: unknown): SettingsObject {
  return value && typeof value === 'object' ? (value as SettingsObject) : {};
}

export function parseDepartmentModuleSettings(rawSettings: unknown): DepartmentModuleSettings {
  const settings = asObject(rawSettings);
  const section = asObject(settings.departmentModuleSettings);
  const enabledRaw = asObject(section.enabledModules);
  const tabsRaw = asObject(section.tabs);

  const enabledModules: Partial<Record<DepartmentModuleCode, boolean>> = {};
  const tabs: Partial<Record<DepartmentModuleCode, Record<string, boolean>>> = {};

  for (const code of DEPT_MODULE_CODES) {
    const enabled = enabledRaw[code];
    if (typeof enabled === 'boolean') enabledModules[code] = enabled;

    const tabMap = asObject(tabsRaw[code]);
    const parsed: Record<string, boolean> = {};
    for (const [tabId, value] of Object.entries(tabMap)) {
      if (typeof value === 'boolean') parsed[tabId] = value;
    }
    if (Object.keys(parsed).length > 0) tabs[code] = parsed;
  }

  return { enabledModules, tabs };
}

export function isDepartmentModuleEnabled(
  config: DepartmentModuleSettings,
  code: DepartmentModuleCode,
): boolean {
  return config.enabledModules[code] !== false;
}

export function enabledTabsForDepartment(
  config: DepartmentModuleSettings,
  code: DepartmentModuleCode,
): string[] {
  const defaults = DEFAULT_DEPARTMENT_TABS[code] ?? [];
  const overrides = config.tabs[code] ?? {};
  return defaults.filter((tabId) => overrides[tabId] !== false);
}

export function mergeDepartmentModuleSettingsIntoChurchSettings(
  rawSettings: unknown,
  patch:
    | DepartmentModuleSettings
    | {
        enabledModules?: Record<string, boolean>;
        tabs?: Record<string, Record<string, boolean>>;
      }
    | undefined,
): SettingsObject {
  const current = asObject(rawSettings);
  if (!patch) return current;

  const prev = parseDepartmentModuleSettings(current);
  const merged: DepartmentModuleSettings = {
    enabledModules: { ...prev.enabledModules },
    tabs: { ...prev.tabs },
  };

  for (const code of DEPT_MODULE_CODES) {
    const enabled = patch.enabledModules?.[code];
    if (typeof enabled === 'boolean') merged.enabledModules[code] = enabled;
    const tabPatch = patch.tabs?.[code];
    if (!tabPatch) continue;
    const allowedTabs = new Set(DEFAULT_DEPARTMENT_TABS[code] ?? []);
    const nextTabs = { ...(prev.tabs[code] ?? {}) };
    for (const [tabId, value] of Object.entries(tabPatch)) {
      if (allowedTabs.has(tabId) && typeof value === 'boolean') nextTabs[tabId] = value;
    }
    merged.tabs[code] = nextTabs;
  }

  return {
    ...current,
    departmentModuleSettings: merged,
  };
}
