'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, Loader2, Search, UserPlus, X } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { cn } from '@/lib/utils';
import { CellLeaderRegisterForm } from '@/components/ministry-cells/CellLeaderRegisterForm';
import { WsfOrgMinisterInviteForm } from '@/components/ministry-cells/WsfOrgMinisterInviteForm';

export type DeputyCandidate = { id: string; name: string; email: string };

type ProvincialCandidate = { id: string; name: string; email: string; phone?: string | null };

type CellMinisterCandidate = {
  memberId: string;
  userId: string | null;
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  needsLogin?: boolean;
};

export type CellPersonPickerSource =
  | { type: 'cell-minister'; excludeBranchId?: string }
  | { type: 'deputy'; candidates: DeputyCandidate[] }
  | { type: 'provincial'; excludeProvinceId?: string }
  | { type: 'district'; excludeOrgUnitId?: string }
  | { type: 'zone'; excludeOrgUnitId?: string };

export type CellPersonPickerAddNew =
  | 'cell-leader'
  | 'provincial-minister'
  | 'district-minister'
  | 'zonal-minister';

function formatMinister(c: CellMinisterCandidate) {
  const name = `${c.firstName} ${c.lastName}`.trim();
  const contact = c.email ? ` (${c.email})` : '';
  const login = c.needsLogin ? ' — no login yet' : '';
  return `${name}${contact}${login}`;
}

function formatDeputy(c: DeputyCandidate) {
  return c.email ? `${c.name} (${c.email})` : c.name;
}

function filterDeputyCandidates(list: DeputyCandidate[], search: string) {
  const q = search.trim().toLowerCase();
  if (!q) return list.slice(0, 80);
  return list.filter(
    (c) => c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q),
  );
}

function filterProvincialCandidates(list: ProvincialCandidate[], search: string) {
  const q = search.trim().toLowerCase();
  if (!q) return list.slice(0, 80);
  return list.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      (c.phone?.toLowerCase().includes(q) ?? false),
  );
}

function formatProvincial(c: ProvincialCandidate) {
  return c.email ? `${c.name} (${c.email})` : c.name;
}

type PersonMode = 'directory' | 'add-new';

export function CellPersonPicker({
  idPrefix,
  label = 'Person',
  value,
  onChange,
  disabled,
  enabled = true,
  source,
  fullWidth,
  addNew = 'cell-leader',
  excludeUserId,
  provincialDirectoryOnly = false,
  directoryModeLabel = 'From Church Directory',
  addNewModeLabel = 'Add New',
}: {
  idPrefix: string;
  label?: string;
  value: string;
  onChange: (userId: string) => void;
  disabled?: boolean;
  enabled?: boolean;
  source: CellPersonPickerSource;
  addNew?: CellPersonPickerAddNew;
  /** Use inside modals — picker spans container width; directory dialog portals to body. */
  fullWidth?: boolean;
  excludeUserId?: string;
  /** When provincial source: directory lists only role-eligible ministers (no broad congregant search). */
  provincialDirectoryOnly?: boolean;
  directoryModeLabel?: string;
  addNewModeLabel?: string;
}) {
  const [mounted, setMounted] = useState(false);
  const [mode, setMode] = useState<PersonMode>('directory');
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedLabel, setSelectedLabel] = useState('');

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (!directoryOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [directoryOpen]);

  useEffect(() => {
    if (!value) {
      setSelectedLabel('');
      return;
    }
    if (source.type === 'deputy') {
      const hit = source.candidates.find((c) => c.id === value);
      if (hit) setSelectedLabel(formatDeputy(hit));
    }
  }, [value, source]);

  const ministerQuery = useMemo(() => {
    const params = new URLSearchParams();
    if (debouncedSearch.length >= 2) params.set('search', debouncedSearch);
    if (source.type === 'cell-minister' && source.excludeBranchId) {
      params.set('excludeBranchId', source.excludeBranchId);
    }
    if (value) params.set('includeUserId', value);
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [debouncedSearch, source, value]);

  const usesCongregantDirectory =
    source.type === 'cell-minister' ||
    source.type === 'provincial' ||
    source.type === 'district' ||
    source.type === 'zone';

  const usesWsfOrgDirectory =
    source.type === 'provincial' || source.type === 'district' || source.type === 'zone';

  const skipCongregantSearch = usesWsfOrgDirectory && provincialDirectoryOnly;

  const ministerSearchEnabled =
    enabled &&
    usesCongregantDirectory &&
    !skipCongregantSearch &&
    directoryOpen &&
    (debouncedSearch.length >= 2 ||
      (source.type === 'cell-minister' && Boolean(value)));

  const { data: ministerCandidates = [], isLoading: ministerLoading, isFetching } =
    useApiQuery<CellMinisterCandidate[]>(
      [
        'ministry-cells',
        'cell-minister-candidates',
        debouncedSearch,
        source.type === 'cell-minister' ? source.excludeBranchId ?? '' : '',
        source.type,
        value,
      ],
      `/ministry-cells/cell-minister-candidates${ministerQuery}`,
      { enabled: ministerSearchEnabled },
    );

  useEffect(() => {
    if (!usesCongregantDirectory || !value) return;
    const hit = ministerCandidates.find((c) => c.userId === value || c.id === value);
    if (hit) setSelectedLabel(formatMinister(hit));
  }, [ministerCandidates, value, usesCongregantDirectory]);

  const provincialQuery = useMemo(() => {
    if (source.type !== 'provincial') return '';
    const params = new URLSearchParams();
    if (source.excludeProvinceId) params.set('excludeProvinceId', source.excludeProvinceId);
    if (value) params.set('includeUserId', value);
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [source, value]);

  const { data: provincialCandidates = [] } = useApiQuery<ProvincialCandidate[]>(
    [
      'ministry-cells',
      'provincial-leader-candidates',
      source.type === 'provincial' ? source.excludeProvinceId ?? '' : '',
      value,
    ],
    `/ministry-cells/provincial-leader-candidates${provincialQuery}`,
    {
      enabled:
        enabled &&
        source.type === 'provincial' &&
        (directoryOpen || Boolean(value)),
    },
  );

  useEffect(() => {
    if (source.type !== 'provincial' || !value) return;
    const hit = provincialCandidates.find((c) => c.id === value);
    if (hit) setSelectedLabel(formatProvincial(hit));
  }, [provincialCandidates, value, source.type]);

  const districtQuery = useMemo(() => {
    if (source.type !== 'district') return '';
    const params = new URLSearchParams();
    if (source.excludeOrgUnitId) params.set('excludeOrgUnitId', source.excludeOrgUnitId);
    if (value) params.set('includeUserId', value);
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [source, value]);

  const { data: districtCandidates = [] } = useApiQuery<ProvincialCandidate[]>(
    [
      'ministry-cells',
      'district-minister-candidates',
      source.type === 'district' ? source.excludeOrgUnitId ?? '' : '',
      value,
    ],
    `/ministry-cells/district-minister-candidates${districtQuery}`,
    {
      enabled: enabled && source.type === 'district' && (directoryOpen || Boolean(value)),
    },
  );

  const zonalQuery = useMemo(() => {
    if (source.type !== 'zone') return '';
    const params = new URLSearchParams();
    if (source.excludeOrgUnitId) params.set('excludeOrgUnitId', source.excludeOrgUnitId);
    if (value) params.set('includeUserId', value);
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [source, value]);

  const { data: zonalCandidates = [] } = useApiQuery<ProvincialCandidate[]>(
    [
      'ministry-cells',
      'zonal-minister-candidates',
      source.type === 'zone' ? source.excludeOrgUnitId ?? '' : '',
      value,
    ],
    `/ministry-cells/zonal-minister-candidates${zonalQuery}`,
    {
      enabled: enabled && source.type === 'zone' && (directoryOpen || Boolean(value)),
    },
  );

  useEffect(() => {
    if (source.type !== 'district' || !value) return;
    const hit = districtCandidates.find((c) => c.id === value);
    if (hit) setSelectedLabel(formatProvincial(hit));
  }, [districtCandidates, value, source.type]);

  useEffect(() => {
    if (source.type !== 'zone' || !value) return;
    const hit = zonalCandidates.find((c) => c.id === value);
    if (hit) setSelectedLabel(formatProvincial(hit));
  }, [zonalCandidates, value, source.type]);

  const deputyResults = useMemo(() => {
    if (source.type !== 'deputy') return [];
    return filterDeputyCandidates(source.candidates, debouncedSearch);
  }, [source, debouncedSearch]);

  const provincialResults = useMemo(() => {
    if (source.type !== 'provincial') return [];
    return filterProvincialCandidates(provincialCandidates, debouncedSearch).filter(
      (c) => c.id !== excludeUserId,
    );
  }, [source, provincialCandidates, debouncedSearch, excludeUserId]);

  const districtResults = useMemo(() => {
    if (source.type !== 'district') return [];
    return filterProvincialCandidates(districtCandidates, debouncedSearch).filter(
      (c) => c.id !== excludeUserId,
    );
  }, [source, districtCandidates, debouncedSearch, excludeUserId]);

  const zonalResults = useMemo(() => {
    if (source.type !== 'zone') return [];
    return filterProvincialCandidates(zonalCandidates, debouncedSearch).filter(
      (c) => c.id !== excludeUserId,
    );
  }, [source, zonalCandidates, debouncedSearch, excludeUserId]);

  const wsfOrgDirectoryResults = useMemo(() => {
    if (source.type === 'provincial') return provincialResults;
    if (source.type === 'district') return districtResults;
    if (source.type === 'zone') return zonalResults;
    return [];
  }, [source.type, provincialResults, districtResults, zonalResults]);

  const wsfOrgDirectoryHeading = useMemo(() => {
    if (source.type === 'provincial') return 'Eligible provincial ministers';
    if (source.type === 'district') return 'Eligible district ministers';
    if (source.type === 'zone') return 'Eligible zonal ministers';
    return 'Eligible ministers';
  }, [source.type]);

  const wsfOrgEmptyHint = useMemo(() => {
    if (source.type === 'provincial') {
      return 'No eligible provincial ministers in the directory. Use Add new member to register one.';
    }
    if (source.type === 'district') {
      return 'No eligible district ministers in the directory. Use Add new member to invite one.';
    }
    if (source.type === 'zone') {
      return 'No eligible zonal ministers in the directory. Use Add new member to invite one.';
    }
    return 'No eligible ministers found.';
  }, [source.type]);

  const pickMinister = async (c: CellMinisterCandidate) => {
    try {
      let userId = c.userId;
      if (!userId && c.needsLogin) {
        const prov = await api.post<{ userId: string }>(
          '/ministry-cells/leadership/provision-member-login',
          { memberId: c.memberId },
        );
        userId = prov.data.userId;
      }
      if (!userId) {
        toast.error('Could not resolve a login for this person');
        return;
      }
      onChange(userId);
      setSelectedLabel(formatMinister({ ...c, needsLogin: false, userId }));
      setDirectoryOpen(false);
      setSearch('');
    } catch (err: unknown) {
      toast.error(apiErrorMessage(err, 'Could not prepare login for this person'));
    }
  };

  const pickDeputy = (c: DeputyCandidate) => {
    onChange(c.id);
    setSelectedLabel(formatDeputy(c));
    setDirectoryOpen(false);
    setSearch('');
  };

  const pickProvincial = (c: ProvincialCandidate) => {
    onChange(c.id);
    setSelectedLabel(formatProvincial(c));
    setDirectoryOpen(false);
    setSearch('');
  };

  const onRegistered = (userId: string) => {
    onChange(userId);
    setMode('directory');
    if (source.type === 'provincial') {
      setSelectedLabel('Provincial minister selected');
    } else if (source.type === 'district') {
      setSelectedLabel('District minister selected');
    } else if (source.type === 'zone') {
      setSelectedLabel('Zonal minister selected');
    } else {
      setSelectedLabel('Selected person');
    }
  };

  const modeTabClass = (active: boolean) =>
    cn(
      'rounded-md px-3 py-2 text-xs font-semibold transition-colors sm:text-sm',
      fullWidth && 'flex-1',
      active
        ? 'bg-primary text-primary-foreground shadow-sm'
        : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground',
    );

  const modeButtons = (
    <div
      className={cn(
        'inline-flex max-w-full rounded-lg border border-border bg-muted/30 p-0.5',
        fullWidth ? 'w-full' : 'w-auto',
      )}
      role="group"
      aria-label="Person source"
    >
      <button
        type="button"
        disabled={disabled}
        className={modeTabClass(mode === 'directory')}
        aria-pressed={mode === 'directory'}
        onClick={() => setMode('directory')}
      >
        {directoryModeLabel}
      </button>
      <button
        type="button"
        disabled={disabled}
        className={modeTabClass(mode === 'add-new')}
        aria-pressed={mode === 'add-new'}
        onClick={() => setMode('add-new')}
      >
        {addNewModeLabel}
      </button>
    </div>
  );

  const congregantSearchList = (
    <>
      {debouncedSearch.length > 0 && debouncedSearch.length < 2 ? (
        <li className="px-4 py-6 text-center text-sm text-muted-foreground">
          Type at least 2 characters to search.
        </li>
      ) : null}
      {(ministerLoading || isFetching) && debouncedSearch.length >= 2 ? (
        <li className="flex justify-center gap-2 px-4 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Searching congregants…
        </li>
      ) : null}
      {!ministerLoading &&
        debouncedSearch.length >= 2 &&
        ministerCandidates.length === 0 &&
        !isFetching ? (
          <li className="px-4 py-6 text-center text-sm text-muted-foreground">
            No eligible people found. Try Add New or a different search.
          </li>
        ) : null}
      {ministerCandidates
        .filter((c) => (c.userId ?? c.id) !== excludeUserId)
        .map((c) => (
        <li key={c.id} role="option" aria-selected={c.userId === value || c.id === value}>
          <button
            type="button"
            className={cn(
              'w-full px-4 py-2.5 text-left text-sm hover:bg-muted',
              (c.userId === value || c.id === value) && 'bg-muted/80 font-medium',
            )}
            onClick={() => void pickMinister(c)}
          >
            {formatMinister(c)}
          </button>
        </li>
      ))}
    </>
  );

  const directoryDialog =
    directoryOpen && mounted ? (
      <div
        className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        onClick={() => setDirectoryOpen(false)}
      >
        <div
          className="flex max-h-[min(85dvh,32rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${idPrefix}-directory-title`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div>
              <h2 id={`${idPrefix}-directory-title`} className="text-base font-semibold">
                Church directory
              </h2>
              <p className="text-xs text-muted-foreground">Search by name, email, or phone</p>
            </div>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              aria-label="Close"
              onClick={() => setDirectoryOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <div className="border-b border-border px-4 py-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                autoFocus
                className="pl-9"
                placeholder={
                  skipCongregantSearch
                    ? 'Filter by name, email, or phone…'
                    : usesCongregantDirectory
                      ? 'Type at least 2 characters…'
                      : 'Search name, email, or phone…'
                }
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoComplete="off"
              />
            </div>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto py-1" role="listbox">
            {source.type === 'cell-minister' || usesWsfOrgDirectory ? (
              <>
                {skipCongregantSearch && usesWsfOrgDirectory ? (
                  <>
                    {wsfOrgDirectoryResults.length === 0 ? (
                      <li className="px-4 py-6 text-center text-sm text-muted-foreground">{wsfOrgEmptyHint}</li>
                    ) : (
                      <>
                        <li className="px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {wsfOrgDirectoryHeading}
                        </li>
                        {wsfOrgDirectoryResults.map((c) => (
                          <li key={c.id} role="option" aria-selected={c.id === value}>
                            <button
                              type="button"
                              className={cn(
                                'w-full px-4 py-2.5 text-left text-sm hover:bg-muted',
                                c.id === value && 'bg-muted/80 font-medium',
                              )}
                              onClick={() => pickProvincial(c)}
                            >
                              {formatProvincial(c)}
                            </button>
                          </li>
                        ))}
                      </>
                    )}
                  </>
                ) : skipCongregantSearch ? null : debouncedSearch.length < 2 ? (
                  <>
                    <li className="px-4 py-4 text-center text-sm text-muted-foreground">
                      Search the congregant directory by name, email, or phone (min. 2 characters).
                    </li>
                    {source.type === 'provincial' && provincialResults.length > 0 ? (
                      <>
                        <li className="px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Eligible provincial ministers
                        </li>
                        {provincialResults.map((c) => (
                          <li key={c.id} role="option" aria-selected={c.id === value}>
                            <button
                              type="button"
                              className={cn(
                                'w-full px-4 py-2.5 text-left text-sm hover:bg-muted',
                                c.id === value && 'bg-muted/80 font-medium',
                              )}
                              onClick={() => pickProvincial(c)}
                            >
                              {formatProvincial(c)}
                            </button>
                          </li>
                        ))}
                      </>
                    ) : null}
                    {source.type === 'district' && districtResults.length > 0 ? (
                      <>
                        <li className="px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {wsfOrgDirectoryHeading}
                        </li>
                        {districtResults.map((c) => (
                          <li key={c.id} role="option" aria-selected={c.id === value}>
                            <button
                              type="button"
                              className={cn(
                                'w-full px-4 py-2.5 text-left text-sm hover:bg-muted',
                                c.id === value && 'bg-muted/80 font-medium',
                              )}
                              onClick={() => pickProvincial(c)}
                            >
                              {formatProvincial(c)}
                            </button>
                          </li>
                        ))}
                      </>
                    ) : null}
                    {source.type === 'zone' && zonalResults.length > 0 ? (
                      <>
                        <li className="px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {wsfOrgDirectoryHeading}
                        </li>
                        {zonalResults.map((c) => (
                          <li key={c.id} role="option" aria-selected={c.id === value}>
                            <button
                              type="button"
                              className={cn(
                                'w-full px-4 py-2.5 text-left text-sm hover:bg-muted',
                                c.id === value && 'bg-muted/80 font-medium',
                              )}
                              onClick={() => pickProvincial(c)}
                            >
                              {formatProvincial(c)}
                            </button>
                          </li>
                        ))}
                      </>
                    ) : null}
                  </>
                ) : (
                  congregantSearchList
                )}
              </>
            ) : (
              <>
                {deputyResults.length === 0 ? (
                  <li className="px-4 py-6 text-center text-sm text-muted-foreground">
                    {source.candidates.length === 0
                      ? 'No eligible people in the directory for this role. Use Add New.'
                      : 'No matches. Try a different search.'}
                  </li>
                ) : null}
                {deputyResults.map((c) => (
                  <li key={c.id} role="option" aria-selected={c.id === value}>
                    <button
                      type="button"
                      className={cn(
                        'w-full px-4 py-2.5 text-left text-sm hover:bg-muted',
                        c.id === value && 'bg-muted/80 font-medium',
                      )}
                      onClick={() => pickDeputy(c)}
                    >
                      {formatDeputy(c)}
                    </button>
                  </li>
                ))}
              </>
            )}
          </ul>
          <div className="shrink-0 border-t border-border p-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full gap-1.5"
              onClick={() => {
                setDirectoryOpen(false);
                setMode('add-new');
              }}
            >
              <UserPlus className="h-4 w-4" />
              Add New person instead
            </Button>
          </div>
        </div>
      </div>
    ) : null;

  return (
    <div className={cn('w-full space-y-2', !fullWidth && 'max-w-md')}>
      <Label htmlFor={`${idPrefix}-trigger`}>{label}</Label>
      {modeButtons}

      {mode === 'directory' ? (
        <Button
          id={`${idPrefix}-trigger`}
          type="button"
          variant="outline"
          disabled={disabled || !enabled}
          className={cn(
            'h-10 w-full justify-between gap-2 px-3 font-normal',
            !fullWidth && 'max-w-md',
          )}
          onClick={() => setDirectoryOpen(true)}
        >
          <span className={cn('truncate text-left text-sm', !selectedLabel && 'text-muted-foreground')}>
            {selectedLabel || 'Select from church directory…'}
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 opacity-60" />
        </Button>
      ) : addNew === 'provincial-minister' ? (
        <WsfOrgMinisterInviteForm
          role="WSF_PROVINCIAL_MINISTER"
          onCreated={onRegistered}
          onCancel={() => setMode('directory')}
        />
      ) : addNew === 'district-minister' ? (
        <WsfOrgMinisterInviteForm
          role="WSF_DISTRICT_MINISTER"
          onCreated={onRegistered}
          onCancel={() => setMode('directory')}
        />
      ) : addNew === 'zonal-minister' ? (
        <WsfOrgMinisterInviteForm
          role="WSF_ZONAL_MINISTER"
          onCreated={onRegistered}
          onCancel={() => setMode('directory')}
        />
      ) : (
        <CellLeaderRegisterForm
          onCreated={onRegistered}
          onCancel={() => setMode('directory')}
          submitLabel="Save & select person"
        />
      )}

      {directoryDialog ? createPortal(directoryDialog, document.body) : null}
    </div>
  );
}