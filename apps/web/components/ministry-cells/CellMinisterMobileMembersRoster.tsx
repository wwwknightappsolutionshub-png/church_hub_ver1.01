'use client';

import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { displayPrivacyValue } from '@/lib/member-privacy';
import { STATUS_LABELS, STATUS_VARIANT } from '@/lib/membership';

type BranchMember = {
  id: string;
  firstName: string;
  lastName: string;
  email?: string | null | { restricted: true; label: string };
  phone?: string | null | { restricted: true; label: string };
  status?: string;
  family?: { id: string; name: string } | null;
  joinedAt?: string;
};

export function CellMinisterMobileMembersRoster({ branchId }: { branchId: string }) {
  const detail = useApiQuery<{ members: BranchMember[] }>(
    ['ministry-cells', 'branch', branchId, 'members-roster'],
    `/ministry-cells/branches/${branchId}`,
    { enabled: !!branchId },
  );

  if (detail.isLoading) {
    return (
      <div className="flex justify-center py-6">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (detail.isError) {
    return (
      <p className="rounded-xl border border-destructive/40 bg-destructive/5 px-3 py-4 text-sm text-destructive">
        Could not load cell membership. Pull to refresh or try again shortly.
      </p>
    );
  }

  const members = detail.data?.members ?? [];

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Cell membership ({members.length})
      </p>
      {members.length === 0 ? (
        <p className="rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
          No members in this cell yet. Search above to add someone from the church directory.
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {members.map((m) => (
            <li key={m.id} className="px-3 py-3 text-sm">
              <p className="font-medium">
                {m.firstName} {m.lastName}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {m.family?.name ? `${m.family.name} · ` : null}
                {displayPrivacyValue(m.email, 'Email restricted')}
              </p>
              {m.phone != null ? (
                <p className="text-xs text-muted-foreground">{displayPrivacyValue(m.phone)}</p>
              ) : null}
              {m.status ? (
                <Badge
                  variant={STATUS_VARIANT[m.status] ?? 'outline'}
                  className="mt-2 text-[10px]"
                >
                  {STATUS_LABELS[m.status] ?? m.status}
                </Badge>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}