'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Sunrise, Inbox } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useQueryClient } from '@tanstack/react-query';
import { DashboardModuleShell } from '@/components/layout/DashboardModuleShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { isChurchAdminRole, isPastorRole } from '@/lib/session-role';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { isTenantModuleEnabled } from '@/lib/tenant-modules';
import { getChopDeviceKey } from '@/lib/chop-device-id';

type ChopDefaults = {
  today: string;
  minDate?: string;
  maxDate?: string;
  meetingDate: string;
  alreadyRecorded: boolean;
  existingId: string | null;
};

const CHOP_DATE_DENIED = 'Sorry, this is not allowed';

function sanitizeChopCountInput(raw: string): string {
  return raw.replace(/\D/g, '');
}

function pickChopDate(
  value: string,
  bounds: { minDate?: string; maxDate?: string },
  onDenied: () => void,
): string | null {
  if (!value) return value;
  if (bounds.minDate && value < bounds.minDate) {
    onDenied();
    return null;
  }
  if (bounds.maxDate && value > bounds.maxDate) {
    onDenied();
    return null;
  }
  return value;
}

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

type PoolRow = {
  id: string;
  meetingDate: string;
  maleCount: number;
  femaleCount: number;
  childrenCount: number;
  testifiersCount: number;
  firstTimersCount: number;
  totalPresent: number;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  submittedBy: { id: string; firstName: string; lastName: string };
  createdAt: string;
};

type PoolSummary = { pendingCount: number };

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
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    userRoles,
    isPlatformOperator,
    isLoading: accessLoading,
    enabledModules,
    canViewChopAttendanceAnalytics,
    canAccessChopAttendance,
    canReviewChopPool,
  } = useModuleAccess();
  const moduleOn = isTenantModuleEnabled(enabledModules, 'chopAttendance');
  useEffect(() => {
    if (accessLoading || isPlatformOperator) return;
    if (!moduleOn) router.replace('/dashboard');
  }, [accessLoading, isPlatformOperator, moduleOn, router]);
  const canCorrect = isPastorRole(userRoles) || isChurchAdminRole(userRoles);
  const canViewRegister = canCorrect || canViewChopAttendanceAnalytics;
  const canSubmitPool = canAccessChopAttendance && !canCorrect;
  const [meetingDate, setMeetingDate] = useState('');
  const [counts, setCounts] = useState(emptyCounts);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [reviewId, setReviewId] = useState<string | null>(null);

  const { data: defaults, isLoading: defaultsLoading } = useApiQuery<ChopDefaults>(
    ['chop-attendance-defaults', 'today'],
    '/membership/chop-attendance/defaults',
    { enabled: moduleOn && !isPlatformOperator && (canSubmitPool || canCorrect) },
  );

  const dateStatusKey = meetingDate || defaults?.today || '';
  const { data: dateStatus, isLoading: dateStatusLoading } = useApiQuery<ChopDefaults>(
    ['chop-attendance-defaults', dateStatusKey],
    `/membership/chop-attendance/defaults?meetingDate=${encodeURIComponent(dateStatusKey)}`,
    { enabled: moduleOn && !isPlatformOperator && Boolean(dateStatusKey) && canCorrect },
  );

  const { data: history = [], isLoading: historyLoading } = useApiQuery<ChopRecord[]>(
    ['chop-attendance-list', '30'],
    '/membership/chop-attendance?limit=30',
    { enabled: moduleOn && !isPlatformOperator && canViewRegister, retry: false },
  );

  const { data: poolSummary } = useApiQuery<PoolSummary>(
    ['chop-pool-summary'],
    '/membership/chop-attendance/pool/summary',
    { enabled: moduleOn && !isPlatformOperator && canReviewChopPool, refetchInterval: 60_000 },
  );

  const { data: poolRows = [], isLoading: poolLoading } = useApiQuery<PoolRow[]>(
    ['chop-pool-list', 'PENDING'],
    '/membership/chop-attendance/pool?status=PENDING&limit=80',
    { enabled: moduleOn && !isPlatformOperator && canReviewChopPool },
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
  const testifiers = Number(counts.testifiersCount) || 0;
  const countsInvalid = testifiers > total;

  const dateBounds = {
    minDate: dateStatus?.minDate ?? defaults?.minDate,
    maxDate: dateStatus?.maxDate ?? defaults?.maxDate,
  };

  const onMeetingDateChange = (value: string) => {
    const next = pickChopDate(value, dateBounds, () => toast.error(CHOP_DATE_DENIED));
    if (next != null) setMeetingDate(next);
  };

  const staffDirectBlocked = Boolean(canCorrect && dateStatus?.alreadyRecorded && !editingId);

  const buildPayload = () => ({
    meetingDate,
    maleCount: Number(counts.maleCount) || 0,
    femaleCount: Number(counts.femaleCount) || 0,
    childrenCount: Number(counts.childrenCount) || 0,
    testifiersCount: Number(counts.testifiersCount) || 0,
    firstTimersCount: Number(counts.firstTimersCount) || 0,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['chop-attendance-defaults'] });
    queryClient.invalidateQueries({ queryKey: ['chop-attendance-list'] });
    queryClient.invalidateQueries({ queryKey: ['chop-pool-summary'] });
    queryClient.invalidateQueries({ queryKey: ['chop-pool-list'] });
    queryClient.invalidateQueries({ queryKey: ['analytics-attendance-performance'] });
  };

  const saveMemberProposal = async () => {
    if (countsInvalid) {
      toast.error('Testifiers cannot exceed total present.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/membership/chop-attendance/pool', {
        ...buildPayload(),
        deviceKey: getChopDeviceKey(),
      });
      toast.success('Sent for verification');
      setCounts(emptyCounts());
      invalidateAll();
    } catch (err: unknown) {
      const msg =
        err &&
        typeof err === 'object' &&
        'response' in err &&
        (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(typeof msg === 'string' ? msg : 'Could not submit proposal');
    } finally {
      setBusy(false);
    }
  };

  const saveStaffOfficial = async () => {
    if (countsInvalid) {
      toast.error('Testifiers cannot exceed total present.');
      return;
    }
    setBusy(true);
    try {
      if (editingId) {
        await api.patch(`/membership/chop-attendance/${editingId}`, buildPayload());
        toast.success('CHOP attendance updated');
      } else {
        await api.post('/membership/chop-attendance', buildPayload());
        toast.success('Official morning prayer attendance recorded');
      }
      setCounts(emptyCounts());
      setEditingId(null);
      invalidateAll();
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

  const startEditOfficial = (row: ChopRecord) => {
    if (!canCorrect) return;
    setEditingId(row.id);
    setReviewId(null);
    setMeetingDate(row.meetingDate);
    setCounts({
      maleCount: String(row.maleCount),
      femaleCount: String(row.femaleCount),
      childrenCount: String(row.childrenCount),
      testifiersCount: String(row.testifiersCount),
      firstTimersCount: String(row.firstTimersCount),
    });
  };

  const startReviewPool = (row: PoolRow) => {
    setReviewId(row.id);
    setEditingId(null);
    setMeetingDate(row.meetingDate);
    setCounts({
      maleCount: String(row.maleCount),
      femaleCount: String(row.femaleCount),
      childrenCount: String(row.childrenCount),
      testifiersCount: String(row.testifiersCount),
      firstTimersCount: String(row.firstTimersCount),
    });
  };

  const acceptPool = async () => {
    if (!reviewId) return;
    if (countsInvalid) {
      toast.error('Testifiers cannot exceed total present.');
      return;
    }
    if (
      meetingDate &&
      ((dateBounds.minDate && meetingDate < dateBounds.minDate) ||
        (dateBounds.maxDate && meetingDate > dateBounds.maxDate))
    ) {
      toast.error(CHOP_DATE_DENIED);
      return;
    }
    setBusy(true);
    try {
      await api.post(`/membership/chop-attendance/pool/${reviewId}/accept`, buildPayload());
      toast.success('Accepted — official figure updated for that date');
      setReviewId(null);
      setCounts(emptyCounts());
      if (defaults?.today) setMeetingDate(defaults.today);
      invalidateAll();
    } catch (err: unknown) {
      const msg =
        err &&
        typeof err === 'object' &&
        'response' in err &&
        (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(typeof msg === 'string' ? msg : 'Could not accept');
    } finally {
      setBusy(false);
    }
  };

  const declinePool = async (id: string) => {
    setBusy(true);
    try {
      await api.post(`/membership/chop-attendance/pool/${id}/decline`, {});
      toast.success('Declined');
      if (reviewId === id) {
        setReviewId(null);
        setCounts(emptyCounts());
      }
      invalidateAll();
    } catch {
      toast.error('Could not decline');
    } finally {
      setBusy(false);
    }
  };

  if (isPlatformOperator) {
    return (
      <p className="p-6 text-sm text-muted-foreground">CHOP attendance is for church tenants only.</p>
    );
  }

  if (!canAccessChopAttendance && !canReviewChopPool) {
    return (
      <p className="p-6 text-sm text-muted-foreground">Morning Prayer (CHOP) is not available for your account.</p>
    );
  }

  return (
    <DashboardModuleShell
      eyebrow="Community"
      title="Morning prayer (CHOP)"
      description={
        canReviewChopPool
          ? 'Review member proposals and publish the official daily headcount. Latest accept wins for each date.'
          : 'Submit proposed headcounts for admin verification. Figures appear in church reports only after acceptance.'
      }
    >
      {canSubmitPool ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sunrise className="h-4 w-4 text-amber-600" />
              Submit proposal
            </CardTitle>
            <CardDescription>
              {defaultsLoading
                ? 'Loading…'
                : 'Your proposal goes to the church verification pool. You will not see declined entries.'}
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
                min={dateBounds.minDate}
                max={dateBounds.maxDate}
                onChange={(e) => onMeetingDateChange(e.target.value)}
                disabled={busy}
              />
            </div>
            <ChopCountFields counts={counts} setCounts={setCounts} busy={busy} disabled={false} />
            <ChopFormFooter
              total={total}
              busy={busy}
              meetingDate={meetingDate}
              disabled={countsInvalid}
              primaryLabel="Send for verification"
              onPrimary={saveMemberProposal}
            />
          </CardContent>
        </Card>
      ) : null}

      {canReviewChopPool ? (
        <Card className={canSubmitPool ? 'mt-6' : ''}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Inbox className="h-4 w-4" />
              Verification inbox
              {(poolSummary?.pendingCount ?? 0) > 0 ? (
                <Badge variant="secondary">{poolSummary?.pendingCount} pending</Badge>
              ) : null}
            </CardTitle>
            <CardDescription>
              Accepting updates the official count for that date. Other pending rows stay in the queue until you
              decline them.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {reviewId ? (
              <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-4">
                <p className="text-sm font-medium">Review and edit before accept</p>
                <div>
                  <Label htmlFor="chop-review-date">Date</Label>
                  <Input
                    id="chop-review-date"
                    type="date"
                    className="mt-1 max-w-xs"
                    value={meetingDate}
                    min={dateBounds.minDate}
                max={dateBounds.maxDate}
                onChange={(e) => onMeetingDateChange(e.target.value)}
                    disabled={busy}
                  />
                </div>
                <ChopCountFields counts={counts} setCounts={setCounts} busy={busy} disabled={false} />
                <div className="flex flex-wrap gap-2">
                  <Button type="button" onClick={acceptPool} disabled={busy || !meetingDate}>
                    {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Accept & publish
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setReviewId(null);
                      setCounts(emptyCounts());
                      if (defaults?.today) setMeetingDate(defaults.today);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}

            {poolLoading ? (
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            ) : poolRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No pending proposals.</p>
            ) : (
              <form
                className="overflow-x-auto"
                onSubmit={(e) => {
                  e.preventDefault();
                }}
              >
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="pb-2 pr-3">Submitted</th>
                      <th className="pb-2 pr-3">Date</th>
                      <th className="pb-2 pr-3">By</th>
                      <th className="pb-2 pr-3 text-right">Total</th>
                      <th className="pb-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {poolRows.map((row) => (
                      <tr key={row.id} className="border-b border-border/60">
                        <td className="py-2 pr-3 text-muted-foreground">
                          {new Date(row.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2 pr-3 font-medium">{row.meetingDate}</td>
                        <td className="py-2 pr-3">
                          {row.submittedBy.firstName} {row.submittedBy.lastName}
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums">{row.totalPresent}</td>
                        <td className="py-2 flex flex-wrap gap-2">
                          <Button type="button" size="sm" variant="outline" onClick={() => startReviewPool(row)}>
                            Review
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="text-destructive"
                            onClick={() => void declinePool(row.id)}
                            disabled={busy}
                          >
                            Decline
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </form>
            )}
          </CardContent>
        </Card>
      ) : null}

      {canCorrect ? (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">Official backfill</CardTitle>
            <CardDescription>
              Record or correct the register directly (bypasses the pool). Use the inbox when verifying member
              proposals.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="chop-staff-date">Date</Label>
              <Input
                id="chop-staff-date"
                type="date"
                className="mt-1 max-w-xs"
                value={meetingDate}
                min={dateBounds.minDate}
                max={dateBounds.maxDate}
                onChange={(e) => onMeetingDateChange(e.target.value)}
                disabled={busy || Boolean(reviewId)}
              />
            </div>
            <ChopCountFields
              counts={counts}
              setCounts={setCounts}
              busy={busy}
              disabled={staffDirectBlocked && !editingId}
            />
            <ChopFormFooter
              total={total}
              busy={busy}
              meetingDate={meetingDate}
              disabled={(staffDirectBlocked && !editingId) || countsInvalid}
              primaryLabel={editingId ? 'Save corrections' : 'Record official'}
              onPrimary={saveStaffOfficial}
              extra={
                editingId ? (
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
                ) : null
              }
            />
            {staffDirectBlocked && !editingId ? (
              <p className="text-sm text-amber-800 dark:text-amber-200">
                This date already has an official row — edit it from the register below or accept a pool entry.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {canViewRegister ? (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">Official register</CardTitle>
            <CardDescription>Published figures used in analytics (admin and pastor).</CardDescription>
          </CardHeader>
          <CardContent>
            {historyLoading ? (
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            ) : history.length === 0 ? (
              <p className="text-sm text-muted-foreground">No official CHOP attendance yet.</p>
            ) : (
              <section className="overflow-x-auto">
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
                              onClick={() => startEditOfficial(row)}
                            >
                              Edit
                            </Button>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </CardContent>
        </Card>
      ) : null}
    </DashboardModuleShell>
  );
}

function ChopCountFields({
  counts,
  setCounts,
  busy,
  disabled,
}: {
  counts: ReturnType<typeof emptyCounts>;
  setCounts: React.Dispatch<React.SetStateAction<ReturnType<typeof emptyCounts>>>;
  busy: boolean;
  disabled: boolean;
}) {
  return (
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
            onChange={(e) =>
              setCounts((prev) => ({ ...prev, [key]: sanitizeChopCountInput(e.target.value) }))
            }
            disabled={busy || disabled}
          />
        </div>
      ))}
    </div>
  );
}

function ChopFormFooter({
  total,
  busy,
  meetingDate,
  onPrimary,
  primaryLabel,
  disabled,
  extra,
}: {
  total: number;
  busy: boolean;
  meetingDate: string;
  onPrimary: () => void;
  primaryLabel: string;
  disabled?: boolean;
  extra?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-sm text-muted-foreground">
        Total present: <span className="font-semibold tabular-nums text-foreground">{total}</span>
      </p>
      <Button type="button" onClick={onPrimary} disabled={busy || !meetingDate || disabled}>
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        {primaryLabel}
      </Button>
      {extra}
    </div>
  );
}