'use client';

import { useMemo, useState } from 'react';
import {
  PLATFORM_MODULE_CATALOG,
  isPlatformCatalogRowEnabled,
  type CatalogDepartmentSettings,
  type ChurchTenantModulesMap,
  type PlatformCatalogKind,
} from '@church-hub/shared-types';
import { Input } from '@/components/ui/input';

const VISIBLE_TENANTS = 6;

export type CatalogChurch = {
  id: string;
  name: string;
  isActive: boolean;
  tenantModules: ChurchTenantModulesMap;
  departmentModuleSettings?: CatalogDepartmentSettings;
};

export function PlatformModuleCatalogTable({
  churches,
  selectedChurchId,
  onSelectChurch,
}: {
  churches: CatalogChurch[];
  selectedChurchId?: string | null;
  onSelectChurch: (churchId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<'all' | PlatformCatalogKind>('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const activeChurches = useMemo(() => churches.filter((church) => church.isActive), [churches]);
  const inactiveCount = churches.length - activeChurches.length;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PLATFORM_MODULE_CATALOG.filter((row) => {
      if (kind !== 'all' && row.kind !== kind) return false;
      if (!q) return true;
      return (
        row.label.toLowerCase().includes(q) ||
        (row.parentLabel ?? '').toLowerCase().includes(q) ||
        row.controlLabel.toLowerCase().includes(q) ||
        row.group.toLowerCase().includes(q)
      );
    }).map((row) => ({
      row,
      users: activeChurches.filter((church) =>
        isPlatformCatalogRowEnabled(row, church.tenantModules, church.departmentModuleSettings),
      ),
    }));
  }, [activeChurches, kind, query]);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-card">
      <div className="flex flex-col gap-3 border-b border-slate-200/80 px-4 py-4 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Module table</h2>
          <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
            Church-wide access for every module and component. A church is listed when its switch
            is on. Components that share a parent switch say so in Controlled by. Click a church
            to edit that tenant.
            {inactiveCount > 0
              ? ` ${inactiveCount} deactivated ${inactiveCount === 1 ? 'church is' : 'churches are'} left out.`
              : ''}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:w-72">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search modules or components"
            aria-label="Search modules or components"
          />
          <div className="flex gap-1" role="group" aria-label="Filter by type">
            {(
              [
                ['all', 'All'],
                ['module', 'Modules'],
                ['component', 'Components'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={kind === id}
                onClick={() => setKind(id)}
                className={
                  kind === id
                    ? 'rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="max-h-[70vh] overflow-auto">
        <table className="w-full min-w-[860px] text-left text-sm">
          <caption className="sr-only">Church modules and components, and which active tenants can open each one</caption>
          <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-900">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Module / component</th>
              <th className="px-4 py-2.5 font-semibold">Type</th>
              <th className="px-4 py-2.5 font-semibold">Controlled by</th>
              <th className="px-4 py-2.5 font-semibold">Active tenants with access</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">
                  {churches.length === 0 ? 'No churches yet.' : 'Nothing matches this search.'}
                </td>
              </tr>
            ) : null}
            {rows.map(({ row, users }) => {
              const open = expanded[row.id] === true;
              const visible = open ? users : users.slice(0, VISIBLE_TENANTS);
              const hidden = users.length - visible.length;
              return (
                <tr key={row.id} className="border-t border-slate-100 align-top dark:border-slate-800">
                  <td className="px-4 py-3">
                    <p className={row.kind === 'component' ? 'pl-4 text-slate-800 dark:text-slate-100' : 'font-medium text-slate-900 dark:text-slate-50'}>
                      {row.label}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {row.group}
                      {row.parentLabel ? ` · ${row.parentLabel}` : ''}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs capitalize text-slate-600 dark:text-slate-300">{row.kind}</td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{row.controlLabel}</td>
                  <td className="px-4 py-3">
                    <p className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                      {users.length} of {activeChurches.length}
                    </p>
                    {users.length === 0 ? (
                      <p className="mt-1 text-xs text-muted-foreground">No active tenant</p>
                    ) : (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {visible.map((church) => (
                          <button
                            key={church.id}
                            type="button"
                            onClick={() => onSelectChurch(church.id)}
                            className={
                              selectedChurchId === church.id
                                ? 'rounded-full bg-slate-900 px-2 py-0.5 text-[11px] text-white dark:bg-slate-100 dark:text-slate-900'
                                : 'rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                            }
                          >
                            {church.name}
                          </button>
                        ))}
                        {hidden > 0 ? (
                          <button
                            type="button"
                            className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-primary"
                            onClick={() => setExpanded((current) => ({ ...current, [row.id]: true }))}
                          >
                            +{hidden} more
                          </button>
                        ) : null}
                        {open && users.length > VISIBLE_TENANTS ? (
                          <button
                            type="button"
                            className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-primary"
                            onClick={() => setExpanded((current) => ({ ...current, [row.id]: false }))}
                          >
                            Show less
                          </button>
                        ) : null}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
