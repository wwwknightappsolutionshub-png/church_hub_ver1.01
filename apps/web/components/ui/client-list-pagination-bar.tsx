'use client';

import { ListPagination } from '@/components/ui/list-pagination';
import { FormSelect } from '@/components/ui/form-select';

const DEFAULT_OPTIONS = [10, 25, 50, 100] as const;

export function ClientListPaginationBar({
  page,
  totalPages,
  total,
  pageSize,
  onPage,
  onPageSizeChange,
  pageSizeOptions = DEFAULT_OPTIONS,
  className,
  idPrefix = 'list',
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  pageSizeOptions?: readonly number[];
  className?: string;
  idPrefix?: string;
}) {
  if (total === 0) return null;

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-1 pt-3">
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>Per page</span>
          <FormSelect
            id={`${idPrefix}-page-size`}
            className="h-8 w-[4.5rem] rounded-md border border-input bg-background px-2 text-xs"
            value={String(pageSize)}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label="Rows per page"
          >
            {pageSizeOptions.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </FormSelect>
        </label>
        <ListPagination
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={pageSize}
          onPage={onPage}
          className="pt-0"
        />
      </div>
    </div>
  );
}