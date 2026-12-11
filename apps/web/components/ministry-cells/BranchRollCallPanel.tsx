'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { nearestSaturdayLocalIso, toLocalCalendarIso } from '@/lib/cell-calendar-date';
import { inspectRollCallMeetingDate } from '@/lib/cell-roll-call-date';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useMobileOrTabletViewport } from '@/lib/hooks/use-mobile-or-tablet-viewport';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

type RosterMember = { memberId: string; name: string; attendanceRatePercent: number | null };
type RollCallStatus = 'PRESENT' | 'ABSENT' | 'EXCUSED';

export function BranchRollCallPanel({ branchId }: { branchId: string }) {
  const { isMobileTablet } = useMobileOrTabletViewport();
  const [meetingDate, setMeetingDate] = useState(() => nearestSaturdayLocalIso());
  const [statusByMember, setStatusByMember] = useState<Record<string, RollCallStatus>>({});
  const [busy, setBusy] = useState(false);

  const stats = useApiQuery<RosterMember[]>(
    ['roll-call-stats', branchId],
    `/ministry-cells/branches/${branchId}/roll-call/member-stats?sessions=12`,
    { enabled: !!branchId },
  );

  const roster = useMemo(() => stats.data ?? [], [stats.data]);
  const rosterMemberIds = useMemo(() => new Set(roster.map((m) => m.memberId)), [roster]);
  const rosterSignature = useMemo(
    () => roster.map((m) => m.memberId).sort().join(','),
    [roster],
  );

  const applyMobileDateRules = useCallback(
    (iso: string): boolean => {
      if (!isMobileTablet) return true;
      const issue = inspectRollCallMeetingDate(iso);
      if (issue === 'future') {
        toast.error('Date is in future, try later');
        return false;
      }
      if (issue === 'too_far_past') {
        toast.error(
          'Selected date is far behind than allowed, please message the church admin for support',
        );
        return false;
      }
      return true;
    },
    [isMobileTablet],
  );

  const handleMeetingDateChange = (value: string) => {
    if (!applyMobileDateRules(value)) return;
    setMeetingDate(value);
  };

  const loadSession = useCallback(async () => {
    if (!roster.length) return;
    try {
      const sessions = await api.get<{ id: string }[]>(
        `/ministry-cells/branches/${branchId}/roll-call/sessions`,
        { params: { from: meetingDate, to: meetingDate } },
      );
      const first = sessions.data[0];
      const map: Record<string, RollCallStatus> = {};
      for (const m of roster) map[m.memberId] = 'ABSENT';

      if (!first) {
        setStatusByMember(map);
        return;
      }

      const detail = await api.get<{
        entries: { memberId: string; status: RollCallStatus }[];
      }>(`/ministry-cells/branches/${branchId}/roll-call/sessions/${first.id}`);

      for (const e of detail.data.entries) {
        if (rosterMemberIds.has(e.memberId)) {
          map[e.memberId] = e.status;
        }
      }
      setStatusByMember(map);
    } catch {
      const init: Record<string, RollCallStatus> = {};
      for (const m of roster) init[m.memberId] = 'ABSENT';
      setStatusByMember(init);
    }
  }, [branchId, meetingDate, roster, rosterMemberIds]);

  useEffect(() => {
    void loadSession();
  }, [loadSession, rosterSignature]);

  const save = async () => {
    if (!applyMobileDateRules(meetingDate)) return;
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
            onChange={handleMeetingDateChange}
            isDateDisabled={(day) => {
              if (day.getDay() !== 6) return true;
              if (!isMobileTablet) return false;
              return inspectRollCallMeetingDate(toLocalCalendarIso(day)) !== null;
            }}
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