'use client';

import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { cn } from '@/lib/utils';

type AddAction = 'cell-minister' | 'provincial-minister' | 'wsf-admin';

export function MinistryCellsAddMenu({
  onPick,
  className,
}: {
  onPick: (action: AddAction) => void;
  className?: string;
}) {
  return (
    <FormSelect
      aria-label="Add"
      className={cn(
        'h-9 min-w-[7.25rem] max-w-[9.5rem] border-border/80 bg-card font-medium text-foreground shadow-sm',
        className,
      )}
      value=""
      onChange={(event) => {
        const next = event.target.value as AddAction | '';
        if (next === 'cell-minister' || next === 'provincial-minister' || next === 'wsf-admin') {
          onPick(next);
        }
      }}
    >
      <option value="">+ Add</option>
      <option value="cell-minister">Cell Minister</option>
      <option value="provincial-minister">Provincial Minister</option>
      <option value="wsf-admin">WSF Secretary / Admin</option>
    </FormSelect>
  );
}

/** Desktop: separate actions; mobile: compact + Add menu. */
export function MinistryCellsManageActions({
  onAddCellMinister,
  onAddProvincialMinister,
  onAddWsfAdmin,
  showMinisterActions = true,
}: {
  onAddCellMinister: () => void;
  onAddProvincialMinister: () => void;
  onAddWsfAdmin?: () => void;
  showMinisterActions?: boolean;
}) {
  if (!showMinisterActions) return null;
  return (
    <>
      <div className="md:hidden">
        <MinistryCellsAddMenu
          onPick={(action) => {
            if (action === 'cell-minister') onAddCellMinister();
            else if (action === 'wsf-admin') onAddWsfAdmin?.();
            else onAddProvincialMinister();
          }}
        />
      </div>
      <div className="hidden flex-wrap items-center gap-2 md:flex">
        {onAddWsfAdmin ? (
          <Button
            size="sm"
            variant="outline"
            className="h-9"
            data-testid="new-wsf-admin-btn"
            onClick={onAddWsfAdmin}
          >
            <Plus className="mr-1.5 h-4 w-4 shrink-0" />
            New WSF Admin
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          className="h-9"
          data-testid="new-provincial-min-btn"
          onClick={onAddProvincialMinister}
        >
          <Plus className="mr-1.5 h-4 w-4 shrink-0" />
          New Provincial Min
        </Button>
        <Button
          size="sm"
          className="h-9"
          data-testid="new-cell-min-btn"
          onClick={onAddCellMinister}
        >
          <Plus className="mr-1.5 h-4 w-4 shrink-0" />
          New Cell Min
        </Button>
      </div>
    </>
  );
}