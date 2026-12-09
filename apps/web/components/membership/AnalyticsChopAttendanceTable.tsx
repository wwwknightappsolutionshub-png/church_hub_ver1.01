'use client';

import { useApiQuery } from '@/lib/hooks/use-api-query';
import { AnalyticsEmptyState, AnalyticsPanel } from '@/components/membership/AnalyticsPanel';

export type ChopAttendanceTableRow = {
  id: string;
  meetingDate: string;
  maleCount: number;
  femaleCount: number;
  childrenCount: number;
  testifiersCount: number;
  firstTimersCount: number;
  totalPresent: number;
  recordedBy?: { firstName: string; lastName: string };
};

export function AnalyticsChopAttendanceTable({
  enabled = true,
  limit = 120,
}: {
  enabled?: boolean;
  limit?: number;
}) {
  const { data, isLoading, isError } = useApiQuery<ChopAttendanceTableRow[]>(
    ['chop-attendance-list', String(limit)],
    `/membership/chop-attendance?limit=${limit}`,
    { enabled, staleTime: 60_000, retry: false },
  );

  const rows = data ?? [];

  return (
    <AnalyticsPanel
      title="CHOP daily register"
      subtitle="Morning prayer headcount — Date, Male, Female, Children, Testifiers, First timers"
      accent="gold"
    >
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading CHOP attendance…</p>
      ) : isError ? (
        <AnalyticsEmptyState>
          CHOP register is available to church admin, pastor, and workforce leaders with analytics
          access.
        </AnalyticsEmptyState>
      ) : rows.length === 0 ? (
        <AnalyticsEmptyState>
          No CHOP attendance yet. Members and leaders can record morning prayer from the CHOP page.
        </AnalyticsEmptyState>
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
                <th className="pb-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-border/60">
                  <td className="py-2 pr-3 font-medium">{row.meetingDate}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{row.maleCount}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{row.femaleCount}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{row.childrenCount}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{row.testifiersCount}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{row.firstTimersCount}</td>
                  <td className="py-2 text-right tabular-nums font-medium">{row.totalPresent}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AnalyticsPanel>
  );
}