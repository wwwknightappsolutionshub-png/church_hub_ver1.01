'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  CHURCH_TENANT_MODULE_LABELS,
  type ChurchTenantModulesMap,
} from '@church-hub/shared-types';
import {
  PLATFORM_DEPT_MODULE_CODES,
  PLATFORM_DEPT_MODULE_LABELS,
  PLATFORM_DEPT_TABS,
  PLATFORM_MODULE_GROUPS,
  departmentTabLabel,
} from '@/lib/platform-tenant-module-groups';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type DepartmentModuleDraft = {
  enabledModules: Record<string, boolean>;
  tabs: Record<string, Record<string, boolean>>;
};

export function PlatformTenantModulesEditor({
  moduleDraft,
  setModuleDraft,
  deptDraft,
  setDeptDraft,
  onSave,
  saving,
  canWrite,
}: {
  moduleDraft: ChurchTenantModulesMap;
  setModuleDraft: (next: ChurchTenantModulesMap) => void;
  deptDraft: DepartmentModuleDraft;
  setDeptDraft: React.Dispatch<React.SetStateAction<DepartmentModuleDraft>>;
  onSave: () => void;
  saving: boolean;
  canWrite: boolean;
}) {
  const [openModuleGroup, setOpenModuleGroup] = useState<string | null>(PLATFORM_MODULE_GROUPS[0]?.title ?? null);
  const [openDept, setOpenDept] = useState<string | null>(null);

  return (
    <div className="space-y-8">
      <section>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Church-wide modules</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Turn features on or off for every user in this tenant. Disabled modules disappear from navigation
          and API access for that church.
        </p>
        <div className="mt-3 space-y-2">
          {PLATFORM_MODULE_GROUPS.map((group) => {
            const open = openModuleGroup === group.title;
            return (
              <div key={group.title} className="overflow-hidden rounded-lg border">
                <button
                  type="button"
                  className="flex w-full items-center justify-between bg-muted/40 px-3 py-2.5 text-left text-sm font-semibold"
                  aria-expanded={open}
                  onClick={() => setOpenModuleGroup((cur) => (cur === group.title ? null : group.title))}
                >
                  <span className="text-xs uppercase tracking-wide text-muted-foreground">{group.title}</span>
                  <ChevronDown
                    className={cn('h-4 w-4 transition-transform', open ? 'rotate-0' : '-rotate-90')}
                  />
                </button>
                {open ? (
                  <div className="grid gap-1.5 p-2 sm:grid-cols-2 lg:grid-cols-3">
                    {group.ids.map((id) => (
                      <label
                        key={id}
                        className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50"
                      >
                        <input
                          type="checkbox"
                          disabled={!canWrite}
                          checked={moduleDraft[id] !== false}
                          onChange={(e) => setModuleDraft({ ...moduleDraft, [id]: e.target.checked })}
                        />
                        {CHURCH_TENANT_MODULE_LABELS[id]}
                      </label>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Department modules</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Control service-unit department experiences (choir, ushering, children, and similar).
        </p>
        <div className="mt-3 space-y-2">
          {PLATFORM_DEPT_MODULE_CODES.map((code) => {
            const enabled = deptDraft.enabledModules[code] !== false;
            const tabs = PLATFORM_DEPT_TABS[code];
            const open = openDept === code;
            return (
              <div key={code} className="overflow-hidden rounded-lg border">
                <div className="flex items-center gap-2 bg-muted/40 px-3 py-2">
                  <input
                    type="checkbox"
                    disabled={!canWrite}
                    checked={enabled}
                    onChange={(e) =>
                      setDeptDraft((prev) => ({
                        ...prev,
                        enabledModules: { ...prev.enabledModules, [code]: e.target.checked },
                      }))
                    }
                  />
                  <button
                    type="button"
                    className="flex flex-1 items-center justify-between text-left text-sm font-medium"
                    aria-expanded={open}
                    onClick={() => setOpenDept((cur) => (cur === code ? null : code))}
                  >
                    <span>{PLATFORM_DEPT_MODULE_LABELS[code]}</span>
                    <ChevronDown
                      className={cn('h-4 w-4 transition-transform', open ? 'rotate-0' : '-rotate-90')}
                    />
                  </button>
                </div>
                {open ? (
                  <div className="grid gap-1 p-2 sm:grid-cols-3 lg:grid-cols-4">
                    {tabs.map((tabId) => (
                      <label key={`${code}-${tabId}`} className="flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={(deptDraft.tabs[code]?.[tabId] ?? true) && enabled}
                          disabled={!enabled || !canWrite}
                          onChange={(e) =>
                            setDeptDraft((prev) => ({
                              ...prev,
                              tabs: {
                                ...prev.tabs,
                                [code]: { ...(prev.tabs[code] ?? {}), [tabId]: e.target.checked },
                              },
                            }))
                          }
                        />
                        {departmentTabLabel(code, tabId)}
                      </label>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {canWrite ? (
        <Button size="sm" onClick={onSave} disabled={saving}>
          Save tenant modules & departments
        </Button>
      ) : null}
    </div>
  );
}