'use client';

import { useEffect, useMemo, useState } from 'react';

const DEFAULT_PAGE_SIZE = 25;

export function useClientListPagination<T>(
  items: T[],
  options?: {
    pageSize?: number;
    /** When this changes, page resets to 1 (e.g. search query). */
    resetKey?: string;
  },
) {
  const initialSize = options?.pageSize ?? DEFAULT_PAGE_SIZE;
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialSize);

  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    setPage(1);
  }, [options?.resetKey, pageSize]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const slice = useMemo(() => {
    const start = (page - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, page, pageSize]);

  return {
    page,
    setPage,
    pageSize,
    setPageSize,
    slice,
    total,
    totalPages,
  };
}