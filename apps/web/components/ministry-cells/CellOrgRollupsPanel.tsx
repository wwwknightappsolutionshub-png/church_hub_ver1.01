'use client';

import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { MinistryCellsOrgRollupsDto } from '@church-hub/shared-types';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { useClientListPagination } from '@/lib/hooks/use-client-list-pagination';
import { ClientListPaginationBar } from '@/components/ui/client-list-pagination-bar';

const levelLabel: Record<string, string> = {
  province: 'Province',
  district: 'District',
  zone: 'Zone',
};

type RollupBranch = {
  branchId: string;
  name: string;
  memberCount: number;
  avgAttendance: number;
  reportCompliance: number;
};

function OrgRollupBranchesTable({ branches }: { branches: RollupBranch[] }) {
  const pagination = useClientListPagination(branches, { pageSize: 15 });
  const pageBranches = pagination.slice;

  return (
    <>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th className="py-2 pr-4 font-medium">Cell</th>
            <th className="py-2 pr-4 font-medium">Members</th>
            <th className="py-2 pr-4 font-medium">Avg attendance</th>
            <th className="py-2 font-medium">Report %</th>
          </tr>
        </thead>
        <tbody>
          {pageBranches.map((b) => (
            <tr key={b.branchId} className="border-b border-border/60">
              <td className="py-2 pr-4">{b.name}</td>
              <td className="py-2 pr-4">{b.memberCount}</td>
              <td className="py-2 pr-4">{b.avgAttendance}</td>
              <td className="py-2">{b.reportCompliance}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ClientListPaginationBar
        idPrefix="org-rollup-branches"
        className="mt-2"
        page={pagination.page}
        totalPages={pagination.totalPages}
        total={pagination.total}
        pageSize={pagination.pageSize}
        onPage={pagination.setPage}
        onPageSizeChange={pagination.setPageSize}
        pageSizeOptions={[10, 15, 25, 50]}
      />
    </>
  );
}

export function CellOrgRollupsPanel() {
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 90);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));

  const path = useMemo(() => {
    const q = new URLSearchParams();
    q.set('from', new Date(from).toISOString());
    q.set('to', new Date(to).toISOString());
    return `/ministry-cells/org-rollups?${q.toString()}`;
  }, [from, to]);

  const { data, isLoading } = useApiQuery<MinistryCellsOrgRollupsDto>(
    ['ministry-cells', 'org-rollups', from, to],
    path,
  );

  if (isLoading) {
    return (
      <div className="flex justify-center py-12 text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (!data?.orgHierarchyEnabled) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-muted-foreground">
          Org hierarchy is not enabled. Approve an org migration under Org structure to see area
          rollups.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <DateField
          id="org-rollups-from"
          aria-label="From date"
          placeholder="From date"
          value={from}
          onChange={setFrom}
          max={to || undefined}
        />
        <DateField
          id="org-rollups-to"
          aria-label="To date"
          placeholder="To date"
          value={to}
          onChange={setTo}
          min={from || undefined}
        />
      </div>

      {!data.units.length ? (
        <p className="text-sm text-muted-foreground">No org units in your scope.</p>
      ) : null}

      {data.units.map((unit) => (
        <Card key={unit.orgUnitId}>
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">
              {levelLabel[unit.levelKey] ?? unit.levelKey}: {unit.name}
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {unit.branchCount} cell{unit.branchCount === 1 ? '' : 's'} · {unit.memberCount} members
              · avg attendance {unit.avgAttendance} · report compliance {unit.reportCompliance}%
            </p>
          </CardHeader>
          {unit.branches.length > 0 ? (
            <CardContent className="overflow-x-auto">
              <OrgRollupBranchesTable branches={unit.branches} />
            </CardContent>
          ) : (
            <CardContent className="text-sm text-muted-foreground">No cells linked to this area yet.</CardContent>
          )}
        </Card>
      ))}
    </div>
  );
}