'use client';

import { Loader2, MapPin } from 'lucide-react';
import type { CellBranchSuggestionDto } from '@church-hub/shared-types';
import { Button } from '@/components/ui/button';
import { CELL_SUGGESTION_REASON_LABEL } from '@/lib/cell-branch-suggestions';
import { cn } from '@/lib/utils';

interface CellBranchSuggestionPanelProps {
  postcode: string;
  suggestions: CellBranchSuggestionDto[];
  loading?: boolean;
  error?: string | null;
  selectedBranchId?: string;
  onSelect: (branchId: string) => void;
  disabled?: boolean;
  className?: string;
}

export function CellBranchSuggestionPanel({
  postcode,
  suggestions,
  loading,
  error,
  selectedBranchId,
  onSelect,
  disabled,
  className,
}: CellBranchSuggestionPanelProps) {
  if (!postcode.trim()) return null;

  return (
    <div
      className={cn(
        'rounded-lg border border-sky-200 bg-sky-50/80 p-3 dark:border-sky-900 dark:bg-sky-950/30',
        className,
      )}
    >
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-sky-800 dark:text-sky-200">
        <MapPin className="h-3.5 w-3.5" />
        Suggested cells for {postcode.trim()}
      </div>
      {loading ? (
        <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Finding matching ministries…
        </p>
      ) : null}
      {error ? <p className="mt-2 text-sm text-destructive">{error}</p> : null}
      {!loading && !error && suggestions.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          No cell matches yet. Set province coverage in Ministry/Cells or pick a branch manually.
        </p>
      ) : null}
      {!loading && suggestions.length > 0 ? (
        <ul className="mt-2 space-y-2">
          {suggestions.map((s) => {
            const selected = selectedBranchId === s.branchId;
            return (
              <li
                key={s.branchId}
                className={cn(
                  'flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card px-3 py-2',
                  selected && 'border-primary ring-1 ring-primary/30',
                )}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{s.branchName}</p>
                  <p className="text-xs text-muted-foreground">
                    {CELL_SUGGESTION_REASON_LABEL[s.reason] ?? s.reason}
                    {s.distanceKm != null && s.reason === 'nearest_geography'
                      ? ` · ${s.distanceKm} km`
                      : ''}
                    {s.provinceName ? ` · ${s.provinceName}` : ''}
                    {s.branchPostcode ? ` · ${s.branchPostcode}` : ''}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={selected ? 'secondary' : 'outline'}
                  disabled={disabled || selected}
                  onClick={() => onSelect(s.branchId)}
                >
                  {selected ? 'Selected' : 'Use this cell'}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}