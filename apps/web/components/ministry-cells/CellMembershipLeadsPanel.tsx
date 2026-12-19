'use client';

import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { BranchRow } from '@/components/ministry-cells/types';
import { useClientListPagination } from '@/lib/hooks/use-client-list-pagination';
import { ClientListPaginationBar } from '@/components/ui/client-list-pagination-bar';

type LeadRow = {
  followUpId: string;
  name: string;
  postCode: string | null;
  actualAddress: string | null;
  addressSource: string | null;
  nearbyBranchId: string | null;
  nearbyBranchName: string | null;
  createdAt: string;
};

export function CellMembershipLeadsPanel() {
  const { data, isLoading, refetch } = useApiQuery<{ items: LeadRow[] }>(
    ['ministry-cells', 'cell-membership-leads'],
    '/ministry-cells/cell-membership-leads',
  );
  const { data: branches = [] } = useApiQuery<BranchRow[]>(
    ['ministry-cells', 'branches'],
    '/ministry-cells/branches',
  );
  const branchById = useMemo(
    () => new Map(branches.map((b) => [b.id, b.name])),
    [branches],
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [draftBranch, setDraftBranch] = useState<Record<string, string>>({});
  const [draftAddress, setDraftAddress] = useState<Record<string, string>>({});

  const items = data?.items ?? [];
  const pagination = useClientListPagination(items, {
    pageSize: 25,
    resetKey: String(items.length),
  });
  const visibleItems = pagination.slice;

  const saveLead = async (lead: LeadRow) => {
    setBusyId(lead.followUpId);
    try {
      await api.patch(`/ministry-cells/cell-membership-leads/${lead.followUpId}`, {
        contactAddressLine: draftAddress[lead.followUpId] ?? lead.actualAddress ?? '',
        wsfCellBranchId: draftBranch[lead.followUpId] ?? lead.nearbyBranchId,
      });
      toast.success('Lead updated');
      await refetch();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not update lead'));
    } finally {
      setBusyId(null);
    }
  };

  const assignLead = async (lead: LeadRow) => {
    const branchId = draftBranch[lead.followUpId] ?? lead.nearbyBranchId;
    if (!branchId) {
      toast.error('Choose a cell branch before assigning');
      return;
    }
    setBusyId(lead.followUpId);
    try {
      await api.post(`/ministry-cells/cell-membership-leads/${lead.followUpId}/assign`, {
        branchId,
      });
      toast.success('Member assigned to cell');
      await refetch();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not assign lead'));
    } finally {
      setBusyId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
        No cell membership leads with a postcode are waiting for assignment.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-2">Name</th>
            <th className="px-3 py-2">Post code</th>
            <th className="px-3 py-2">Actual address</th>
            <th className="px-3 py-2">Nearby cell</th>
            <th className="px-3 py-2 text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {visibleItems.map((lead) => {
            const branchId = draftBranch[lead.followUpId] ?? lead.nearbyBranchId ?? '';
            const address = draftAddress[lead.followUpId] ?? lead.actualAddress ?? '';
            const busy = busyId === lead.followUpId;
            return (
              <tr key={lead.followUpId} className="border-b border-border/80 align-top">
                <td className="px-3 py-3 font-medium">{lead.name}</td>
                <td className="px-3 py-3 text-muted-foreground">{lead.postCode ?? '—'}</td>
                <td className="px-3 py-3">
                  <Label className="sr-only" htmlFor={`addr-${lead.followUpId}`}>
                    Actual address
                  </Label>
                  <Input
                    id={`addr-${lead.followUpId}`}
                    value={address}
                    onChange={(e) =>
                      setDraftAddress((d) => ({ ...d, [lead.followUpId]: e.target.value }))
                    }
                    className="h-9 min-w-[12rem]"
                  />
                </td>
                <td className="px-3 py-3">
                  <Select
                    value={branchId}
                    onValueChange={(v) =>
                      setDraftBranch((d) => ({ ...d, [lead.followUpId]: v }))
                    }
                  >
                    <SelectTrigger className="h-9 min-w-[10rem]">
                      <SelectValue placeholder="Select cell">
                        {branchById.get(branchId) ?? lead.nearbyBranchName ?? 'Select cell'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {branches.map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </td>
                <td className="space-x-2 px-3 py-3 text-right">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void saveLead(lead)}
                  >
                    Save
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => void assignLead(lead)}
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Assign'}
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ClientListPaginationBar
        idPrefix="cell-membership-leads"
        className="px-3 pb-3"
        page={pagination.page}
        totalPages={pagination.totalPages}
        total={pagination.total}
        pageSize={pagination.pageSize}
        onPage={pagination.setPage}
        onPageSizeChange={pagination.setPageSize}
      />
    </div>
  );
}