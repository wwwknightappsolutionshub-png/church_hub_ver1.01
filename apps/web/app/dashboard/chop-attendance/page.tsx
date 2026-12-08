'use client';

import { useEffect, useState } from 'react';
import { Loader2, Sunrise } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useQueryClient } from '@tanstack/react-query';
import { DashboardModuleShell } from '@/components/layout/DashboardModuleShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { isChurchAdminRole, isPastorRole } from '@/lib/session-role';
import { useModuleAccess } from '@/lib/hooks/use-module-access';

type ChopDefaults = {
  today: string;
  meetingDate: string;
  alreadyRecorded: boolean;
  existingId: string | null;
};

type ChopRecord = {
  id: string;
  meetingDate: string;
  maleCount: number;
  femaleCount: number;
  childrenCount: number;
  testifiersCount: number;
  firstTimersCount: number;
  totalPresent: number;
};

const FIELDS: { key: keyof Omit<ChopRecord, 'id' | 'meetingDate' | 'totalPresent'>; label: string }[] = [
  { key: 'maleCount', label: 'Male' },
  { key: 'femaleCount', label: 'Female' },
  { key: 'childrenCount', label: 'Children' },
  { key: 'testifiersCount', label: 'Testifiers' },
  { key: 'firstTimersCount', label: 'First timers' },
];

const emptyCounts = () => ({
  maleCount: '',
  femaleCount: '',
  childrenCount: '',
  testifiersCount: '',
  firstTimersCount: '',
});

export default function ChopAttendancePage() {
  const queryClient = useQueryClient();
  const {
    userRoles,
    isPlatformOperator,
    workforceLeaderUnitIds,
    workforceReportingUnitIds,
  } = useModuleAccess();
  const canCorrect = isPastorRole(userRoles) || isChurchAdminRole(userRoles);
  const canViewRegister =
    canCorrect ||
    userRoles.includes('LEADER') ||
    (workforceLeaderUnitIds?.length ?? 0) > 0 ||
    (workforceReportingUnitIds?.length ?? 0) > 0;
  const [meetingDate, setMeetingDate] = useState('');
  const [counts, setCounts] = useState(emptyCounts);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data: defaults, isLoading: defaultsLoading } = useApiQuery<ChopDefaults>(
    ['chop-attendance-defaults', 'today'],
    '/membership/chop-attendance/defaults',
    { enabled: !isPlatformOperator },
  );

  const dateStatusKey = meetingDate || defaults?.today || '';
  const { data: dateStatus, isLoading: dateStatusLoading } = useApiQuery<ChopDefaults>(
    ['chop-attendance-defaults', dateStatusKey],
    `/membership/chop-attendance/defaults?meetingDate=${encodeURIComponent(dateStatusKey)}`,
    { enabled: !isPlatformOperator && Boolean(dateStatusKey) },
  );

  const { data: history = [], isLoading: historyLoading } = useApiQuery<ChopRecord[]>(
    ['chop-attendance-list', '30'],
    '/membership/chop-attendance?limit=30',
    { enabled: !isPlatformOperator && canViewRegister, retry: false },
  );

  useEffect(() => {
    if (defaults?.today && !meetingDate) {
      setMeetingDate(defaults.today);
    }
  }, [defaults?.today, meetingDate]);

  const total =
    (Number(counts.maleCount) || 0) +
    (Number(counts.femaleCount) || 0) +
    (Number(counts.childrenCount) || 0);

  const submitBlocked = Boolean(dateStatus?.alreadyRecorded && !editingId);

  const buildPayload = () => ({
    meetingDate,
    maleCount: Number(counts.maleCount) || 0,
    femaleCount: Number(counts.femaleCount) || 0,
    childrenCount: Number(counts.childrenCount) || 0,
    testifiersCount: Number(counts.testifiersCount) || 0,
    firstTimersCount: Number(counts.firstTimersCount) || 0,
  });

  const save = async () => {
    setBusy(true);
    try {
      if (editingId) {
        await api.patch(`/membership/chop-attendance/${editingId}`, buildPayload());
        toast.success('CHOP attendance updated');
      } else {
        await api.post('/membership/chop-attendance', buildPayload());
        toast.success('Morning prayer attendance recorded');
      }
      setCounts(emptyCounts());
      setEditingId(null);
      queryClient.invalidateQueries({ queryKey: ['chop-attendance-defaults'] });
      queryClient.invalidateQueries({ queryKey: ['chop-attendance-list'] });
      queryClient.invalidateQueries({ queryKey: ['analytics-attendance-performance'] });
    } catch (err: unknown) {
      const msg =
        err &&
        typeof err === 'object' &&
        'response' in err &&
        (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(typeof msg === 'string' ? msg : 'Could not save attendance');
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (row: ChopRecord) => {
    if (!canCorrect) return;
    setEditingId(row.id);
    setMeetingDate(row.meetingDate);
    setCounts({
      maleCount: String(row.maleCount),
      femaleCount: String(row.femaleCount),
      childrenCount: String(row.childrenCount),
      testifiersCount: String(row.testifiersCount),
      firstTimersCount: String(row.firstTimersCount),
    });
  };

  if (isPlatformOperator) {
    return (
      <p className="p-6 text-sm text-muted-foreground">CHOP attendance is for church tenants only.</p>
    );
  }

  return (
    <DashboardModuleShell
      eyebrow="Community"
      title="Morning prayer (CHOP)"
      description="Record daily morning prayer headcount. One submission per date — contact admin or pastor to correct figures."
    >
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sunrise className="h-4 w-4 text-amber-600" />
            Submit attendance
          </CardTitle>
          <CardDescription>
            {defaultsLoading || dateStatusLoading ? (
              'Loading…'
            ) : submitBlocked ? (
              <span className="text-amber-800 dark:text-amber-200">
                This date is already recorded. Contact a church admin or pastor if figures need to be
                corrected.
              </span>
            ) : (
              'Counts are shared with church analytics for growth tracking.'
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="chop-date">Date</Label>
            <Input
              id="chop-date"
              type="date"
              className="mt-1 max-w-xs"
              value={meetingDate}
              onChange={(e) => setMeetingDate(e.target.value)}
              disabled={busy}
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {FIELDS.map(({ key, label }) => (
              <div key={key}>
                <Label htmlFor={`chop-${key}`}>{label}</Label>
                <Input
                  id={`chop-${key}`}
                  type="number"
                  min={0}
                  inputMode="numeric"
                  className="mt-1"
                  value={counts[key]}
                  onChange={(e) => setCounts((prev) => ({ ...prev, [key]: e.target.value }))}
                  disabled={busy || (submitBlocked && !editingId)}
                />
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted-foreground">
              Total present: <span className="font-semibold tabular-nums text-foreground">{total}</span>
            </p>
            <Button
              type="button"
              onClick={save}
              disabled={busy || !meetingDate || (submitBlocked && !editingId)}
            >
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {editingId ? 'Save corrections' : 'Submit'}
            </Button>
            {editingId ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setEditingId(null);
                  setCounts(emptyCounts());
                  if (defaults?.today) setMeetingDate(defaults.today);
                }}
              >
                Cancel edit
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {canViewRegister ? (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">Recent entries</CardTitle>
            <CardDescription>
              {canCorrect
                ? 'Admin and pastor can correct any row.'
                : 'Read-only register for workforce and leadership analytics.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {historyLoading ? (
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            ) : history.length === 0 ? (
              <p className="text-sm text-muted-foreground">No CHOP attendance recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="pb-2 pr-3">Date</th>
                      <th className="pb-2 pr-3 text-right">Male</th>
                      <th className="pb-2 pr-3 text-right">Female</th>
                      <th className="pb-2 pr-3 text-right">Children</th>
                      <th className="pb-2 pr-3 text-right">Testifiers</th>
                      <th className="pb-2 pr-3 text-right">First timers</th>
                      {canCorrect ? <th className="pb-2">Actions</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((row) => (
                      <tr key={row.id} className="border-b border-border/60">
                        <td className="py-2 pr-3 font-medium">{row.meetingDate}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{row.maleCount}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{row.femaleCount}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{row.childrenCount}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{row.testifiersCount}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{row.firstTimersCount}</td>
                        {canCorrect ? (
                          <td className="py-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => startEdit(row)}
                            >
                              Edit
                            </Button>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </DashboardModuleShell>
  );
}