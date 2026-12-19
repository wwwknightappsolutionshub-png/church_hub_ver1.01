'use client';

import { useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { CellIncidentReportModal } from '@/components/ministry-cells/CellIncidentReportModal';
import { useCellMinisterBranch } from '@/components/ministry-cells/use-cell-minister-branch';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

type IncidentRow = {
  id: string;
  kind: 'EVENT' | 'WELFARE';
  title: string;
  severity: string;
  status: string;
  createdAt: string;
  reportedBy: { firstName: string; lastName: string };
};

export function CellMinisterIncidentsSection() {
  const dash = useCellMinisterBranch();
  const branchId = dash.data?.branchId ?? '';
  const [modalOpen, setModalOpen] = useState(false);

  const { data: incidents = [], isLoading, refetch } = useApiQuery<IncidentRow[]>(
    ['ministry-cells', 'branch-incidents', branchId],
    `/ministry-cells/branches/${branchId}/incidents`,
    { enabled: !!branchId },
  );

  if (dash.isLoading) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;

  if (!branchId) {
    return <p className="text-sm text-muted-foreground">No cell branch is linked to your account.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground max-w-md">
          Report an event or request welfare support for your cell leadership team.
        </p>
        <Button type="button" size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="mr-1 h-4 w-4" />
          New report
        </Button>
      </div>
      <CellIncidentReportModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        branchId={branchId}
        onSubmitted={() => void refetch()}
      />
      {isLoading ? (
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      ) : incidents.length === 0 ? (
        <p className="text-sm text-muted-foreground">No reports yet for this cell.</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {incidents.map((row) => (
            <li key={row.id} className="space-y-1 px-3 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{row.title}</span>
                <Badge variant={row.kind === 'WELFARE' ? 'destructive' : 'secondary'}>
                  {row.kind === 'WELFARE' ? 'Welfare' : 'Event'}
                </Badge>
                <Badge variant="outline">{row.status}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {row.kind === 'WELFARE' ? `Priority: ${row.severity}` : 'Event report'}
                {' · '}
                {new Date(row.createdAt).toLocaleString()}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}