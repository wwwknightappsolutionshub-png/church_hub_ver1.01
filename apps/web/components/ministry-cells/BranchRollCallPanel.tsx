'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

type RosterMember = { memberId: string; name: string; attendanceRatePercent: number | null };
type RollCallStatus = 'PRESENT' | 'ABSENT' | 'EXCUSED';

function nearestSaturdayIso(): string {
  const d = new Date();
  const day = d.getDay();
  const diff = day === 6 ? 0 : day === 0 ? -1 : -(day + 1);
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

export function BranchRollCallPanel({ branchId }: { branchId: string }) {
  const [meetingDate, setMeetingDate] = useState(nearestSaturdayIso());
  const [statusByMember, setStatusByMember] = useState<Record<string, RollCallStatus>>({});
  const [busy, setBusy] = useState(false);

  const stats = useApiQuery<RosterMember[]>(
    ['roll-call-stats', branchId],
    `/ministry-cells/branches/${branchId}/roll-call/member-stats?sessions=12`,
    { enabled: !!branchId },
  );

  const roster = useMemo(() => stats.data ?? [], [stats.data]);

  const loadSession = async () => {
    try {
      const sessions = await api.get<{ id: string }[]>(
        `/ministry-cells/branches/${branchId}/roll-call/sessions`,
        { params: { from: meetingDate, to: meetingDate } },
      );
      const first = sessions.data[0];
      if (!first) {
        const init: Record<string, RollCallStatus> = {};
        for (const m of roster) init[m.memberId] = 'ABSENT';
        setStatusByMember(init);
        return;
      }
      const detail = await api.get<{
        entries: { memberId: string; status: RollCallStatus }[];
      }>(`/ministry-cells/branches/${branchId}/roll-call/sessions/${first.id}`);
      const map: Record<string, RollCallStatus> = {};
      for (const m of roster) map[m.memberId] = 'ABSENT';
      for (const e of detail.data.entries) map[e.memberId] = e.status;
      setStatusByMember(map);
    } catch {
      const init: Record<string, RollCallStatus> = {};
      for (const m of roster) init[m.memberId] = 'ABSENT';
      setStatusByMember(init);
    }
  };

  useEffect(() => {
    if (roster.length) void loadSession();
  }, [meetingDate, branchId, roster.length]);

  const save = async () => {
    setBusy(true);
    try {
      const entries = roster.map((m) => ({
        memberId: m.memberId,
        status: statusByMember[m.memberId] ?? 'ABSENT',
      }));
      await api.put(`/ministry-cells/branches/${branchId}/roll-call/sessions`, {
        meetingDate: new Date(`${meetingDate}T12:00:00`).toISOString(),
        entries,
      });
      toast.success('Roll call saved');
      await stats.refetch();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Roll call was not saved'));
    } finally {
      setBusy(false);
    }
  };

  if (stats.isLoading) {
    return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;
  }

  return (
    <div className="space-y-4" data-testid="cell-roll-call-panel">
      <div className="max-w-xs">
        <Label htmlFor="roll-call-meeting-date" className="text-xs">
          Saturday meeting
        </Label>
        <div className="mt-1">
          <DateField
            id="roll-call-meeting-date"
            aria-label="Saturday meeting"
            value={meetingDate}
            onChange={setMeetingDate}
            isDateDisabled={(day) => day.getDay() !== 6}
          />
        </div>
      </div>
      <ul className="divide-y rounded-xl border">
        {roster.map((m) => {
          const status = statusByMember[m.memberId] ?? 'ABSENT';
          return (
            <li key={m.memberId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div>
                <p className="text-sm font-medium">{m.name}</p>
                <p className="text-xs text-muted-foreground">
                  Attendance rate: {m.attendanceRatePercent ?? '—'}%
                </p>
              </div>
              <div className="flex gap-1">
                {(['PRESENT', 'ABSENT', 'EXCUSED'] as const).map((s) => (
                  <Button
                    key={s}
                    type="button"
                    size="sm"
                    variant={status === s ? 'default' : 'outline'}
                    className={cn('h-8 text-[11px]', status === s && s === 'ABSENT' && 'bg-destructive')}
                    onClick={() =>
                      setStatusByMember((prev) => ({ ...prev, [m.memberId]: s }))
                    }
                  >
                    {s === 'PRESENT' ? 'Present' : s === 'ABSENT' ? 'Absent' : 'Excused'}
                  </Button>
                ))}
              </div>
            </li>
          );
        })}
        {roster.length === 0 ? (
          <li className="px-3 py-6 text-center text-sm text-muted-foreground">No members in this cell yet.</li>
        ) : null}
      </ul>
      <Button type="button" disabled={busy || !roster.length} onClick={() => void save()}>
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Save roll call
      </Button>
    </div>
  );
}