'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { cn } from '@/lib/utils';

export interface LeaderCandidate {
  id: string;
  memberId?: string;
  userId?: string | null;
  needsLogin?: boolean;
  firstName: string;
  lastName: string;
  email: string;
}

interface BranchLeaderSelectProps {
  value: string;
  onChange: (userId: string) => void;
  id?: string;
  label?: string;
  disabled?: boolean;
  enabled?: boolean;
  /** When editing a branch, keep its current minister selectable. */
  excludeBranchId?: string;
}

function formatCandidate(c: LeaderCandidate) {
  const name = `${c.firstName} ${c.lastName}`.trim();
  const contact = c.email ? ` (${c.email})` : '';
  const login = c.needsLogin ? ' — no login yet' : '';
  return `${name}${contact}${login}`;
}

export function BranchLeaderSelect({
  value,
  onChange,
  id = 'leaderUserId',
  label = 'Cell leader',
  disabled,
  enabled = true,
  excludeBranchId,
}: BranchLeaderSelectProps) {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [listOpen, setListOpen] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (debouncedSearch.length >= 2) params.set('search', debouncedSearch);
    if (excludeBranchId) params.set('excludeBranchId', excludeBranchId);
    if (value) params.set('includeUserId', value);
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [debouncedSearch, excludeBranchId, value]);

  const { data: candidates = [], isLoading, isFetching } = useApiQuery<LeaderCandidate[]>(
    ['ministry-cells', 'cell-minister-candidates', debouncedSearch, excludeBranchId ?? '', value],
    `/ministry-cells/cell-minister-candidates${query}`,
    { enabled: enabled && (debouncedSearch.length >= 2 || Boolean(value)) },
  );

  const selectedLabel = useMemo(() => {
    const hit = candidates.find((c) => c.id === value);
    if (hit) return formatCandidate(hit);
    return value ? 'Selected minister' : '';
  }, [candidates, value]);

  useEffect(() => {
    if (!value) return;
    const hit = candidates.find((c) => c.id === value);
    if (hit && !search) {
      setSearch(formatCandidate(hit));
    }
  }, [value, candidates, search]);

  const pick = async (c: LeaderCandidate) => {
    try {
      let userId = c.userId ?? null;
      if (!userId && c.needsLogin && c.memberId) {
        const prov = await api.post<{ userId: string }>(
          '/ministry-cells/leadership/provision-member-login',
          { memberId: c.memberId },
        );
        userId = prov.data.userId;
      }
      if (!userId) {
        userId = c.userId ?? (c.needsLogin ? null : c.id);
      }
      if (!userId) {
        toast.error('Could not resolve a login for this person');
        return;
      }
      onChange(userId);
      setSearch(formatCandidate({ ...c, needsLogin: false, userId }));
      setListOpen(false);
    } catch (err: unknown) {
      toast.error(apiErrorMessage(err, 'Could not prepare login for this person'));
    }
  };

  const showDropdown = listOpen && !disabled && debouncedSearch.length >= 2 && candidates.length > 0;

  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setListOpen(true);
          if (!e.target.value.trim()) onChange('');
        }}
        onFocus={() => setListOpen(true)}
        onBlur={() => {
          window.setTimeout(() => setListOpen(false), 150);
        }}
        placeholder="Search by name or email (min. 2 characters)"
        disabled={disabled}
        autoComplete="off"
        role="combobox"
        aria-expanded={showDropdown}
        aria-controls={`${id}-listbox`}
      />
      {value && !search && selectedLabel ? (
        <p className="text-xs text-muted-foreground">{selectedLabel}</p>
      ) : null}
      {(isLoading || isFetching) && debouncedSearch.length >= 2 ? (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" />
          Searching…
        </p>
      ) : null}
      {!isLoading && debouncedSearch.length > 0 && debouncedSearch.length < 2 ? (
        <p className="text-xs text-muted-foreground">Type at least 2 characters to search.</p>
      ) : null}
      {!isLoading &&
      debouncedSearch.length >= 2 &&
      candidates.length === 0 &&
      !isFetching ? (
        <p className="text-xs text-muted-foreground">
          No eligible members found. They may already be a cell minister, Assistant, or Secretary,
          or need a congregant login linked to their member record.
        </p>
      ) : null}
      {showDropdown ? (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          className="max-h-56 overflow-y-auto rounded-md border border-border bg-card py-1 text-card-foreground shadow-md"
        >
          {candidates.map((c) => (
            <li key={c.id} role="option" aria-selected={c.id === value}>
              <button
                type="button"
                className={cn(
                  'w-full px-3 py-2 text-left text-sm text-foreground hover:bg-muted',
                  c.id === value && 'bg-muted/80 font-medium',
                )}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void pick(c)}
              >
                {formatCandidate(c)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}