'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { cn } from '@/lib/utils';

export interface LeaderCandidate {
  id: string;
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
  return c.email ? `${name} (${c.email})` : name;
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

  const pick = (c: LeaderCandidate) => {
    onChange(c.id);
    setSearch(formatCandidate(c));
    setListOpen(false);
  };

  const showDropdown = listOpen && !disabled && debouncedSearch.length >= 2;

  return (
    <div className="relative">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        className="mt-1"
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
        <p className="mt-1 text-xs text-muted-foreground">{selectedLabel}</p>
      ) : null}
      {(isLoading || isFetching) && debouncedSearch.length >= 2 ? (
        <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" />
          Searching…
        </p>
      ) : null}
      {!isLoading && debouncedSearch.length > 0 && debouncedSearch.length < 2 ? (
        <p className="mt-1 text-xs text-muted-foreground">Type at least 2 characters to search.</p>
      ) : null}
      {!isLoading &&
      debouncedSearch.length >= 2 &&
      candidates.length === 0 &&
      !isFetching ? (
        <p className="mt-1 text-xs text-muted-foreground">
          No eligible members found. They may already be a cell minister, Assistant, or Secretary,
          or need a congregant login linked to their member record.
        </p>
      ) : null}
      {showDropdown && candidates.length > 0 ? (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          className="absolute z-[140] mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-border bg-popover py-1 shadow-md"
        >
          {candidates.map((c) => (
            <li key={c.id} role="option" aria-selected={c.id === value}>
              <button
                type="button"
                className={cn(
                  'w-full px-3 py-2 text-left text-sm hover:bg-muted',
                  c.id === value && 'bg-muted/80 font-medium',
                )}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(c)}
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