'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useMobileOrTabletViewport } from '@/lib/hooks/use-mobile-or-tablet-viewport';
import { useCellMinisterBranch } from '@/components/ministry-cells/use-cell-minister-branch';
import { CellMinisterMobileMembersRoster } from '@/components/ministry-cells/CellMinisterMobileMembersRoster';
import { LazyCongregantEditorForm } from '@/lib/membership-lazy';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type SearchRow = { id: string; name: string; postcode: string };
type FamilyOption = { id: string; name: string };

function invalidateCellMemberQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  branchId: string,
) {
  void queryClient.invalidateQueries({ queryKey: ['ministry-cells', 'branch', branchId] });
  void queryClient.invalidateQueries({ queryKey: ['roll-call-stats', branchId] });
  void queryClient.invalidateQueries({ queryKey: ['wsf-dashboard'] });
}

export function CellMinisterMembersSection() {
  const queryClient = useQueryClient();
  const dash = useCellMinisterBranch();
  const branchId = dash.data?.branchId;
  const { isMobileTablet } = useMobileOrTabletViewport();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const search = useApiQuery<SearchRow[]>(
    ['wsf-member-search', query],
    `/ministry-cells/wsf/member-search?q=${encodeURIComponent(query)}`,
    { enabled: query.trim().length >= 2 },
  );
  const families = useApiQuery<FamilyOption[]>(['membership-families'], '/membership/families', {
    enabled: showEditor,
  });

  const addExisting = async (memberId: string) => {
    if (!branchId) return;
    setBusy(true);
    try {
      await api.post(`/ministry-cells/branches/${branchId}/members`, { memberId });
      toast.success('Member added');
      setQuery('');
      if (branchId) invalidateCellMemberQueries(queryClient, branchId);
      await dash.refetch();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not add member'));
    } finally {
      setBusy(false);
    }
  };

  if (dash.isLoading) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;

  return (
    <div className="space-y-4 max-w-xl">
      <Label htmlFor="cm-member-search">Search by name or postcode</Label>
      <Input id="cm-member-search" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="divide-y rounded-xl border">
        {(search.data ?? []).map((row) => (
          <li key={row.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span>
              <span className="font-medium">{row.name}</span>
              <span className="ml-2 text-muted-foreground">{row.postcode}</span>
            </span>
            <Button type="button" size="sm" disabled={busy} onClick={() => void addExisting(row.id)}>
              Add
            </Button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="outline" onClick={() => setShowEditor(true)}>
        Register new congregant
      </Button>
      {showEditor && branchId ? (
        <LazyCongregantEditorForm
          families={(families.data ?? []).map((f) => ({ id: f.id, name: f.name }))}
          createMemberPath={`/ministry-cells/branches/${branchId}/members/create`}
          catalogPath="/ministry-cells/registry-catalog"
          defaultCellBranchId={branchId}
          lockCellBranch
          dialogTitle="Add congregant to this cell"
          submitLabel="Create and add to this cell"
          onClose={() => setShowEditor(false)}
          onSaved={() => {
            setShowEditor(false);
            toast.success('Congregant added');
            invalidateCellMemberQueries(queryClient, branchId);
            void dash.refetch();
          }}
        />
      ) : null}
      {isMobileTablet && branchId ? (
        <CellMinisterMobileMembersRoster branchId={branchId} />
      ) : null}
    </div>
  );
}