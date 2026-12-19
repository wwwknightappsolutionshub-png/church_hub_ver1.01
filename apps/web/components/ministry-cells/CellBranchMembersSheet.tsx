'use client';

import { useMemo } from 'react';
import { Loader2, Users, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RequestMemberAccessButton } from '@/components/privacy/RequestMemberAccessButton';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { displayPrivacyValue } from '@/lib/member-privacy';
import { STATUS_LABELS, STATUS_VARIANT } from '@/lib/membership';
import { isChurchLeadershipRole } from '@/lib/session-role';
import { cn } from '@/lib/utils';
import { useClientListPagination } from '@/lib/hooks/use-client-list-pagination';
import { ClientListPaginationBar } from '@/components/ui/client-list-pagination-bar';
import {
  DashboardOverlayPortal,
  DASHBOARD_OVERLAY_Z,
  dashboardSheetPanelClassName,
  DASHBOARD_OVERLAY_SCROLL_CN,
} from '@/components/ui/dashboard-overlay-portal';

export interface BranchListMember {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  email?: string | null | { restricted: true; label: string };
  phone?: string | null | { restricted: true; label: string };
  status?: string;
  family?: { id: string; name: string } | null;
  joinedAt?: string;
}

interface BranchDetailMembersResponse {
  id: string;
  name: string;
  memberCount: number;
  members?: Array<{
    id: string;
    firstName: string;
    lastName: string;
    email?: string | null | { restricted: true; label: string };
    phone?: string | null | { restricted: true; label: string };
    status?: string;
    family?: { id: string; name: string } | null;
    joinedAt?: string;
  }>;
}

function normalizeMember(m: NonNullable<BranchDetailMembersResponse['members']>[number]): BranchListMember {
  return {
    id: m.id,
    firstName: m.firstName,
    lastName: m.lastName,
    name: `${m.firstName} ${m.lastName}`.trim(),
    email: m.email,
    phone: m.phone,
    status: m.status,
    family: m.family ?? null,
    joinedAt: m.joinedAt,
  };
}

export function CellBranchMembersSheet({
  branchId,
  branchName,
  memberCount,
  onClose,
}: {
  branchId: string;
  branchName: string;
  memberCount: number;
  onClose: () => void;
}) {
  const { userRoles } = useModuleAccess();
  const isLeadership = isChurchLeadershipRole(userRoles);
  const { data, isLoading, isError } = useApiQuery<BranchDetailMembersResponse>(
    ['ministry-cells', 'branch', branchId, 'members-sheet'],
    `/ministry-cells/branches/${branchId}`,
    { enabled: !!branchId },
  );

  const members = useMemo(
    () => (data?.members ?? []).map(normalizeMember),
    [data?.members],
  );

  const pagination = useClientListPagination(members, {
    pageSize: 25,
    resetKey: branchId,
  });
  const pageMembers = pagination.slice;

  const displayName = data?.name ?? branchName;
  const count = data?.memberCount ?? memberCount;

  const thClass =
    'whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground';

  return (
    <DashboardOverlayPortal open lockScroll>
    <div className={cn('fixed inset-0 flex items-end justify-center sm:items-center sm:p-4', DASHBOARD_OVERLAY_Z)}>
      <button
        type="button"
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
        aria-label="Close"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="branch-members-title"
        className={dashboardSheetPanelClassName(
          'relative z-10 max-w-4xl border border-border bg-card shadow-2xl max-h-[min(88dvh,640px)]',
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 id="branch-members-title" className="font-heading text-lg font-bold">
                {displayName} — members
              </h2>
              <p className="text-sm text-muted-foreground">
                {count} member{count === 1 ? '' : 's'} in this cell branch
              </p>
              {!isLeadership ? (
                <div className="mt-2">
                  <RequestMemberAccessButton />
                </div>
              ) : null}
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5" />
          </Button>
        </div>

        <div className={cn('flex-1 overflow-auto', DASHBOARD_OVERLAY_SCROLL_CN)}>
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 px-5 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              Loading members…
            </div>
          ) : isError ? (
            <p className="px-5 py-10 text-center text-sm text-destructive">
              We could not load branch members just now. Please try again — your roster data stays safe.
            </p>
          ) : members.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted-foreground">
              No members assigned to this branch yet.
            </p>
          ) : (
            <table className="w-full min-w-[640px] text-sm">
              <thead className="sticky top-0 z-10 bg-muted">
                <tr className="border-b border-border">
                  <th className={thClass}>Member name</th>
                  <th className={thClass}>Family</th>
                  <th className={cn(thClass, 'hidden sm:table-cell')}>Email</th>
                  <th className={cn(thClass, 'hidden md:table-cell')}>Phone</th>
                  <th className={thClass}>Status</th>
                  <th className={cn(thClass, 'hidden lg:table-cell')}>Joined cell</th>
                </tr>
              </thead>
              <tbody>
                {pageMembers.map((m) => (
                  <tr key={m.id} className="border-b border-border/60 last:border-0">
                    <td className="px-4 py-3 font-medium">{m.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{m.family?.name ?? '—'}</td>
                    <td className="hidden max-w-[200px] truncate px-4 py-3 text-muted-foreground sm:table-cell">
                      {displayPrivacyValue(m.email)}
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-muted-foreground md:table-cell">
                      {displayPrivacyValue(m.phone)}
                    </td>
                    <td className="px-4 py-3">
                      {m.status ? (
                        <Badge variant={STATUS_VARIANT[m.status] ?? 'outline'} className="text-xs">
                          {STATUS_LABELS[m.status] ?? m.status}
                        </Badge>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-muted-foreground lg:table-cell">
                      {m.joinedAt
                        ? new Date(m.joinedAt).toLocaleDateString(undefined, {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {members.length > 0 ? (
            <ClientListPaginationBar
              idPrefix="branch-members-sheet"
              className="px-5 pb-2"
              page={pagination.page}
              totalPages={pagination.totalPages}
              total={pagination.total}
              pageSize={pagination.pageSize}
              onPage={pagination.setPage}
              onPageSizeChange={pagination.setPageSize}
            />
          ) : null}
        </div>

        <div className="shrink-0 border-t border-border px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" className="w-full sm:w-auto" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
    </DashboardOverlayPortal>
  );
}
