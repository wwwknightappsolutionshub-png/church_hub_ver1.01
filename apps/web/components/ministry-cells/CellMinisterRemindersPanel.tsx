'use client';

import { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type ReminderRow = {
  memberId: string;
  name: string;
  consecutiveSaturdayAbsences: number;
  redFlag: boolean;
  critical: boolean;
};

export function CellMinisterRemindersPanel({ branchId }: { branchId: string }) {
  const { data = [], isLoading, refetch } = useApiQuery<ReminderRow[]>(
    ['cell-reminders', branchId],
    `/ministry-cells/branches/${branchId}/reminders`,
    { enabled: !!branchId },
  );
  const [pokingId, setPokingId] = useState<string | null>(null);

  const poke = async (memberId: string) => {
    setPokingId(memberId);
    try {
      await api.post(`/ministry-cells/branches/${branchId}/reminders/poke`, { memberId });
      toast.success('We Miss You message sent');
      await refetch();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Message was not sent'));
    } finally {
      setPokingId(null);
    }
  };

  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;

  return (
    <div className="space-y-3" data-testid="cell-reminders-panel">
      <p className="text-sm text-muted-foreground">
        Two consecutive Saturday absences trigger a flag; four trigger a check-up alert to you (email + in-app).
      </p>
      <ul className="divide-y rounded-xl border">
        {data.map((row) => (
          <li
            key={row.memberId}
            className={cn(
              'flex flex-wrap items-center justify-between gap-2 px-3 py-2',
              row.redFlag && 'bg-destructive/5',
            )}
          >
            <div>
              <p className="text-sm font-medium">{row.name}</p>
              <p className="text-xs text-muted-foreground">
                {row.consecutiveSaturdayAbsences} consecutive Saturday absence
                {row.consecutiveSaturdayAbsences === 1 ? '' : 's'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {row.redFlag ? (
                <Badge variant={row.critical ? 'destructive' : 'secondary'} className="text-[10px]">
                  {row.critical ? '4+ weeks' : '2+ weeks'}
                </Badge>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pokingId === row.memberId}
                onClick={() => void poke(row.memberId)}
              >
                {pokingId === row.memberId ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <Send className="mr-1 h-3 w-3" />
                    Poke
                  </>
                )}
              </Button>
            </div>
          </li>
        ))}
        {data.length === 0 ? (
          <li className="px-3 py-6 text-center text-sm text-muted-foreground">No members yet.</li>
        ) : null}
      </ul>
    </div>
  );
}