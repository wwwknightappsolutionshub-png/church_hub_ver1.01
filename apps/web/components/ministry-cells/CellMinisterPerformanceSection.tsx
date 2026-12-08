'use client';

import { Loader2 } from 'lucide-react';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useCellMinisterBranch } from '@/components/ministry-cells/use-cell-minister-branch';

type StatRow = {
  memberId: string;
  name: string;
  presentCount: number;
  sessionsInWindow: number;
  attendanceRatePercent: number | null;
};

export function CellMinisterPerformanceSection() {
  const dash = useCellMinisterBranch();
  const branchId = dash.data?.branchId ?? '';
  const stats = useApiQuery<StatRow[]>(
    ['roll-call-perf', branchId],
    `/ministry-cells/branches/${branchId}/roll-call/member-stats?sessions=12`,
    { enabled: Boolean(dash.data?.branchId) },
  );

  if (dash.isLoading || stats.isLoading) {
    return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;
  }

  return (
    <div className="overflow-hidden rounded-xl border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th className="px-3 py-2 font-medium">Member</th>
            <th className="px-3 py-2 font-medium">Present</th>
            <th className="px-3 py-2 font-medium">Sessions</th>
            <th className="px-3 py-2 font-medium">Rate</th>
          </tr>
        </thead>
        <tbody>
          {(stats.data ?? []).map((row) => (
            <tr key={row.memberId} className="border-t">
              <td className="px-3 py-2">{row.name}</td>
              <td className="px-3 py-2">{row.presentCount}</td>
              <td className="px-3 py-2">{row.sessionsInWindow}</td>
              <td className="px-3 py-2">{row.attendanceRatePercent ?? '—'}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}