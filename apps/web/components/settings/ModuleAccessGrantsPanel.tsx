'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { refreshModuleAccess } from '@/lib/refresh-module-access';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormSelect } from '@/components/ui/form-select';
import { Badge } from '@/components/ui/badge';
import { DELEGABLE_DASHBOARD_MODULES } from '@church-hub/shared-types';
import { useClientListPagination } from '@/lib/hooks/use-client-list-pagination';
import { ClientListPaginationBar } from '@/components/ui/client-list-pagination-bar';

type GrantRow = {
  id: string;
  subjectType: string;
  subjectKey: string;
  subjectLabel: string;
  moduleKey: string;
  effect: string;
  updatedAt: string;
};

type ServiceUnitOption = { id: string; name: string };

const MODULE_OPTIONS = DELEGABLE_DASHBOARD_MODULES.map((m) => ({
  value: m.key,
  label: m.label,
}));

const LEADER_ROLE_OPTIONS = [
  { value: 'UNIT_ADMIN', label: 'Unit leader (any unit admin)' },
  { value: 'ESTABLISHMENT', label: 'Establishment unit leader' },
  { value: 'WORKFORCE', label: 'Workforce / Elders unit leader' },
  { value: 'CELL_LEADER', label: 'Cell leader / deputy' },
  { value: 'PROVINCIAL_PASTOR', label: 'Provincial pastor' },
] as const;

const SUBJECT_TYPES = [
  { value: 'EMAIL', label: 'Member email' },
  { value: 'UNIT', label: 'Service unit' },
  { value: 'LEADER_ROLE', label: 'Leader role' },
] as const;

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';

export function ModuleAccessGrantsPanel() {
  const qc = useQueryClient();
  const listKey = ['module-grants-admin'];
  const { data: rows = [], isLoading } = useApiQuery<GrantRow[]>(listKey, '/access/module-grants');
  const { data: units = [] } = useApiQuery<ServiceUnitOption[]>(
    ['service-units-list'],
    '/service-units',
    { staleTime: 120_000 },
  );

  const [subjectType, setSubjectType] = useState<(typeof SUBJECT_TYPES)[number]['value']>('EMAIL');
  const [subjectKey, setSubjectKey] = useState('');
  const [moduleKey, setModuleKey] = useState<string>(MODULE_OPTIONS[0]?.value ?? '/dashboard/lounge');
  const [effect, setEffect] = useState<'ALLOW' | 'DENY'>('DENY');

  const subjectOptions = useMemo(() => {
    if (subjectType === 'UNIT') {
      return units.map((u) => ({ value: u.id, label: u.name }));
    }
    if (subjectType === 'LEADER_ROLE') {
      return [...LEADER_ROLE_OPTIONS];
    }
    return [];
  }, [subjectType, units]);

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        subjectType,
        subjectKey: subjectType === 'EMAIL' ? subjectKey.trim() : subjectKey,
        moduleKey,
        effect,
      };
      await api.put('/access/module-grants', payload);
    },
    onSuccess: async () => {
      toast.success('Access rule saved');
      setSubjectKey('');
      await qc.invalidateQueries({ queryKey: listKey });
      await refreshModuleAccess(qc);
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Could not save access rule')),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/access/module-grants/${id}`);
    },
    onSuccess: async () => {
      toast.success('Rule removed');
      await qc.invalidateQueries({ queryKey: listKey });
      await refreshModuleAccess(qc);
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Could not remove access rule')),
  });

  const moduleLabel = (key: string) =>
    MODULE_OPTIONS.find((m) => m.value === key)?.label ?? key;

  const rulesPagination = useClientListPagination(rows, { pageSize: 25 });
  const rulesPage = rulesPagination.slice;

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        These rules add show or hide overrides on top of existing role checks. Outreach is always on
        for every signed-in user and cannot be hidden here. Staff roles, audit logs, platform
        console, and this screen cannot be granted or denied through rules.
      </p>

      <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium">Applies to</span>
            <FormSelect
              className={SELECT_CLASS}
              value={subjectType}
              onChange={(e) => {
                setSubjectType(e.target.value as (typeof SUBJECT_TYPES)[number]['value']);
                setSubjectKey('');
              }}
            >
              {SUBJECT_TYPES.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </FormSelect>
          </label>
          {subjectType === 'EMAIL' ? (
            <div>
              <label className="mb-1.5 block text-sm font-medium">Email</label>
              <Input
                value={subjectKey}
                onChange={(e) => setSubjectKey(e.target.value)}
                placeholder="member@yourchurch.org"
                autoComplete="off"
              />
            </div>
          ) : (
            <label className="block text-sm">
              <span className="mb-1.5 block font-medium">
                {subjectType === 'UNIT' ? 'Unit' : 'Role'}
              </span>
              <FormSelect
                className={SELECT_CLASS}
                value={subjectKey}
                onChange={(e) => setSubjectKey(e.target.value)}
              >
                <option value="" disabled>
                  Select…
                </option>
                {subjectOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </FormSelect>
            </label>
          )}
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium">Module</span>
            <FormSelect
              className={SELECT_CLASS}
              value={moduleKey}
              onChange={(e) => setModuleKey(e.target.value)}
            >
              {MODULE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </FormSelect>
          </label>
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium">Effect</span>
            <FormSelect
              className={SELECT_CLASS}
              value={effect}
              onChange={(e) => setEffect(e.target.value as 'ALLOW' | 'DENY')}
            >
              <option value="DENY">Hide (deny)</option>
              <option value="ALLOW">Show (allow)</option>
            </FormSelect>
          </label>
        </div>
        <Button
          type="button"
          disabled={save.isPending || (subjectType === 'EMAIL' ? !subjectKey.trim() : !subjectKey)}
          onClick={() => save.mutate()}
        >
          {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save rule
        </Button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border">
        {isLoading ? (
          <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading rules…
          </p>
        ) : rows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">No access overrides yet.</p>
        ) : (
          <>
            <ul className="divide-y divide-border">
              {rulesPage.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                  <Badge variant={row.effect === 'DENY' ? 'destructive' : 'secondary'}>
                    {row.effect === 'DENY' ? 'Hide' : 'Show'}
                  </Badge>
                  <span className="font-medium">{row.subjectLabel}</span>
                  <span className="text-muted-foreground">→</span>
                  <span>{moduleLabel(row.moduleKey)}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="ml-auto text-destructive"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(row.id)}
                    aria-label="Remove rule"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
            <ClientListPaginationBar
              idPrefix="module-grants"
              className="px-4 pb-3"
              page={rulesPagination.page}
              totalPages={rulesPagination.totalPages}
              total={rulesPagination.total}
              pageSize={rulesPagination.pageSize}
              onPage={rulesPagination.setPage}
              onPageSizeChange={rulesPagination.setPageSize}
            />
          </>
        )}
      </div>
    </div>
  );
}