'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { Button } from '@/components/ui/button';

type LeaderRow = {
  memberId: string;
  firstName: string;
  lastName: string;
  email: string | null;
  assignedUnitIds: string[];
};

type UnitRow = { id: string; name: string };

export function WorkforceReportingAssignmentsPanel() {
  const qc = useQueryClient();
  const leadersKey = ['workforce-reporting-leaders'];
  const unitsKey = ['workforce-reporting-units'];
  const { data: leaders = [], isLoading } = useApiQuery<LeaderRow[]>(leadersKey, '/access/workforce-reporting-assignments/leaders');
  const { data: units = [] } = useApiQuery<UnitRow[]>(unitsKey, '/access/workforce-reporting-assignments/units');
  const [draft, setDraft] = useState<Record<string, string[]>>({});

  const save = useMutation({
    mutationFn: async ({ memberId, serviceUnitIds }: { memberId: string; serviceUnitIds: string[] }) => {
      await api.put(`/access/workforce-reporting-assignments/leaders/${memberId}`, { serviceUnitIds });
    },
    onSuccess: () => {
      toast.success('Reporting assignments saved');
      void qc.invalidateQueries({ queryKey: leadersKey });
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Could not save assignments')),
  });

  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;
  if (leaders.length === 0) {
    return <p className="text-sm text-muted-foreground">No Workforce unit leaders found. Assign Workforce unit admins first.</p>;
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Workforce leaders only see attendance and analytics for units assigned here (pure assignment — no church-wide access by role).
      </p>
      {leaders.map((leader) => {
        const selected = draft[leader.memberId] ?? leader.assignedUnitIds;
        const toggle = (unitId: string) => {
          const next = selected.includes(unitId) ? selected.filter((id) => id !== unitId) : [...selected, unitId];
          setDraft((prev) => ({ ...prev, [leader.memberId]: next }));
        };
        return (
          <div key={leader.memberId} className="rounded-xl border p-4">
            <p className="font-medium">
              {leader.firstName} {leader.lastName}
              {leader.email ? <span className="ml-2 text-sm text-muted-foreground">{leader.email}</span> : null}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {units.map((unit) => (
                <label key={unit.id} className="flex items-center gap-2 rounded-md border px-2 py-1 text-sm">
                  <input type="checkbox" checked={selected.includes(unit.id)} onChange={() => toggle(unit.id)} />
                  {unit.name}
                </label>
              ))}
            </div>
            <Button
              className="mt-3"
              size="sm"
              disabled={save.isPending}
              onClick={() => save.mutate({ memberId: leader.memberId, serviceUnitIds: selected })}
            >
              Save
            </Button>
          </div>
        );
      })}
    </div>
  );
}