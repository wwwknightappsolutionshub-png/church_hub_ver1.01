'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { formatMemberName } from '@/lib/service-unit-utils';
import { cn } from '@/lib/utils';

export type RosterMemberHit = {
  id: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  /** Set when API redacts email (unit admin roster search). */
  hasEmail?: boolean;
};

const MIN_SEARCH_LEN = 3;

function formatHit(m: RosterMemberHit) {
  const name = formatMemberName(m);
  return m.email?.trim() ? `${name} (${m.email.trim()})` : name;
}

type MembershipPage = {
  items: RosterMemberHit[];
};

function isMembershipPage(data: unknown): data is MembershipPage {
  return (
    !!data &&
    typeof data === 'object' &&
    Array.isArray((data as MembershipPage).items)
  );
}

export function ChurchRosterMemberAutosuggest({
  id: idProp,
  label = 'Select church member',
  value,
  onChange,
  unitId,
  excludeMemberIds = [],
  disabled,
  placeholder,
  required,
  /** Unit admins: API accepts email fragments only (no name browse). */
  emailOnlySearch = false,
}: {
  id?: string;
  label?: string;
  value: string;
  onChange: (memberId: string, member?: RosterMemberHit) => void;
  /** When set, uses unit-scoped roster search (Establishment / service units). */
  unitId?: string;
  excludeMemberIds?: string[];
  disabled?: boolean;
  placeholder?: string;
  required?: boolean;
  emailOnlySearch?: boolean;
}) {
  const defaultPlaceholder = emailOnlySearch
    ? 'Type part of their email (must include @)…'
    : 'Type at least 3 letters or an email address…';
  const inputPlaceholder = placeholder ?? defaultPlaceholder;
  const reactId = useId();
  const inputId = idProp ?? `roster-member-${reactId}`;
  const listId = `${inputId}-listbox`;
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [displayLabel, setDisplayLabel] = useState('');

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const excludeSet = useMemo(() => new Set(excludeMemberIds), [excludeMemberIds]);

  const unitQuery = useMemo(() => {
    if (!unitId) return '';
    const params = new URLSearchParams();
    if (debounced.length >= MIN_SEARCH_LEN) params.set('q', debounced);
    else if (value) params.set('includeMemberId', value);
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [unitId, debounced, value]);

  const membershipQuery = useMemo(() => {
    if (unitId || debounced.length < MIN_SEARCH_LEN) return '';
    const params = new URLSearchParams({
      search: debounced,
      limit: '25',
      page: '1',
    });
    return `?${params.toString()}`;
  }, [unitId, debounced]);

  const debouncedReady = emailOnlySearch
    ? debounced.includes('@') && debounced.length >= MIN_SEARCH_LEN
    : debounced.length >= MIN_SEARCH_LEN;

  const unitSearchEnabled =
    Boolean(unitId) && !disabled && (debouncedReady || Boolean(value));

  const { data: unitHits = [], isFetching: unitFetching } = useApiQuery<RosterMemberHit[]>(
    ['service-unit-roster-search', unitId ?? '', debounced, value],
    `/service-units/${unitId}/roster-search${unitQuery}`,
    { enabled: unitSearchEnabled },
  );

  const membershipEnabled = !unitId && !disabled && debounced.length >= MIN_SEARCH_LEN;

  const { data: membershipRaw, isFetching: membershipFetching } = useApiQuery<
    RosterMemberHit[] | MembershipPage
  >(
    ['membership-roster-search', debounced],
    `/membership/members${membershipQuery}`,
    { enabled: membershipEnabled },
  );

  const membershipHits = useMemo(() => {
    if (!membershipRaw) return [];
    const list = isMembershipPage(membershipRaw) ? membershipRaw.items : membershipRaw;
    return list.filter((m) => !excludeSet.has(m.id));
  }, [membershipRaw, excludeSet]);

  const hits = unitId ? unitHits : membershipHits;
  const fetching = unitId ? unitFetching : membershipFetching;

  useEffect(() => {
    if (!value) {
      setDisplayLabel('');
      return;
    }
    const hit = hits.find((m) => m.id === value);
    if (hit) setDisplayLabel(formatHit(hit));
  }, [value, hits]);

  const showHint =
    open &&
    search.trim().length > 0 &&
    (search.trim().length < MIN_SEARCH_LEN ||
      (emailOnlySearch && !search.includes('@')));
  const showEmpty =
    open && debouncedReady && !fetching && hits.length === 0;
  const showList =
    open &&
    (hits.length > 0 || fetching || showHint || showEmpty);

  return (
    <div className="space-y-2">
      {label ? <Label htmlFor={inputId}>{label}</Label> : null}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={inputId}
          className="pl-9"
          disabled={disabled}
          required={required && !value}
          placeholder={inputPlaceholder}
          value={open ? search : displayLabel || search}
          autoComplete="off"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          onFocus={() => {
            setOpen(true);
            if (displayLabel && !search) setSearch('');
          }}
          onBlur={() => {
            window.setTimeout(() => setOpen(false), 150);
          }}
          onChange={(e) => {
            setOpen(true);
            setSearch(e.target.value);
            if (value) onChange('', undefined);
          }}
        />
        {showList ? (
          <ul
            id={listId}
            role="listbox"
            className="absolute z-[350] mt-1 max-h-[min(50dvh,240px)] w-full overflow-y-auto rounded-md border border-border bg-popover py-1 shadow-md"
          >
            {showHint ? (
              <li className="px-3 py-4 text-center text-sm text-muted-foreground">
                {emailOnlySearch
                  ? 'Enter part of an email address (include @). Name-only search is reserved for church staff.'
                  : `Type at least ${MIN_SEARCH_LEN} characters (name or email).`}
              </li>
            ) : null}
            {fetching && debouncedReady ? (
              <li className="flex items-center justify-center gap-2 px-3 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Searching…
              </li>
            ) : null}
            {showEmpty ? (
              <li className="px-3 py-4 text-center text-sm text-muted-foreground">
                No matching church members.
              </li>
            ) : null}
            {!fetching
              ? hits.map((m) => (
                  <li key={m.id} role="option" aria-selected={m.id === value}>
                    <button
                      type="button"
                      className={cn(
                        'w-full px-3 py-2 text-left text-sm hover:bg-muted',
                        m.id === value && 'bg-muted/80 font-medium',
                      )}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        onChange(m.id, m);
                        setDisplayLabel(formatHit(m));
                        setSearch('');
                        setOpen(false);
                      }}
                    >
                      {formatHit(m)}
                    </button>
                  </li>
                ))
              : null}
          </ul>
        ) : null}
      </div>
    </div>
  );
}