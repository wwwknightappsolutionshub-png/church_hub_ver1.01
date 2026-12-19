'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DELEGABLE_DASHBOARD_MODULES } from '@church-hub/shared-types';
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

type GrantRow = {
  id: string;
  subjectType: string;
  subjectKey: string;
  subjectLabel: string;
  moduleKey: string;
  effect: string;
  updatedAt: string;
};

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

export function PlatformModuleGrantsPanel({
  churchId,
  canWrite,
}: {
  churchId: string;
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const listKey = ['platform-module-grants', churchId];
  const { data: rows = [], isLoading } = useApiQuery<GrantRow[]>(
    listKey,
    `/platform/churches/${churchId}/module-grants`,
    { enabled: !!churchId },
  );
  const { data: units = [] } = useApiQuery<{ id: string; name: string }[]>(
    ['platform-units', churchId],
    `/platform/churches/${churchId}/service-units`,
    { enabled: !!churchId, staleTime: 120_000 },
  );

  const [subjectType, setSubjectType] = useState<(typeof SUBJECT_TYPES)[number]['value']>('EMAIL');
  const [subjectKey, setSubjectKey] = useState('');
  const [moduleKey, setModuleKey] = useState(DELEGABLE_DASHBOARD_MODULES[0]?.key ?? '/dashboard/lounge');
  const [effect, setEffect] = useState<'ALLOW' | 'DENY'>('DENY');

  const subjectOptions = useMemo(() => {
    if (subjectType === 'UNIT') return units.map((u) => ({ value: u.id, label: u.name }));
    if (subjectType === 'LEADER_ROLE') return [...LEADER_ROLE_OPTIONS];
    return [];
  }, [subjectType, units]);

  const moduleLabel = (key: string) =>
    DELEGABLE_DASHBOARD_MODULES.find((m) => m.key === key)?.label ?? key;

  const save = useMutation({
    mutationFn: async () => {
      await api.put(`/platform/churches/${churchId}/module-grants`, {
        subjectType,
        subjectKey: subjectType === 'EMAIL' ? subjectKey.trim() : subjectKey,
        moduleKey,
        effect,
      });
    },
    onSuccess: async () => {
      toast.success('Access rule saved');
      setSubjectKey('');
      await refreshModuleAccess(qc, churchId);
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Could not save access rule')),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/platform/churches/${churchId}/module-grants/${id}`);
    },
    onSuccess: async () => {
      toast.success('Rule removed');
      await refreshModuleAccess(qc, churchId);
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Could not remove access rule')),
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Hide or allow specific dashboard areas for members, units, or leader roles — on top of tenant
        modules and role checks. Church pastors can manage the same rules under Settings → Module
        access.
      </p>

      {canWrite ? (
        <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
                  placeholder="member@church.org"
                />
              </div>
            ) : (
              <label className="block text-sm">
                <span className="mb-1.5 block font-medium">Target</span>
                <FormSelect
                  className={SELECT_CLASS}
                  value={subjectKey}
                  onChange={(e) => setSubjectKey(e.target.value)}
                >
                  <option value="">Select…</option>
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
                {DELEGABLE_DASHBOARD_MODULES.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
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
                <option value="ALLOW">Show (allow override)</option>
              </FormSelect>
            </label>
          </div>
          <Button
            size="sm"
            disabled={save.isPending || (subjectType === 'EMAIL' ? !subjectKey.trim() : !subjectKey)}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save rule
          </Button>
        </div>
      ) : null}

      <div className="rounded-2xl border border-border">
        <div className="border-b px-4 py-3 text-sm font-semibold">Active rules ({rows.length})</div>
        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : rows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">No per-user or per-unit overrides.</p>
        ) : (
          <ul className="divide-y">
            {rows.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
              >
                <div>
                  <p className="font-medium">{row.subjectLabel}</p>
                  <p className="text-xs text-muted-foreground">
                    {row.subjectType} · {moduleLabel(row.moduleKey)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={row.effect === 'DENY' ? 'destructive' : 'default'}>{row.effect}</Badge>
                  {canWrite ? (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(row.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}