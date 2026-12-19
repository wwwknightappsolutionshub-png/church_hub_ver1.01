'use client';

import { useQuery } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import type { MapRevisionDto } from '@church-hub/shared-types';
import { api } from '@/lib/api';

const REVISION_STALE_MS = 5 * 60_000;

type UseMapDataOptions<T> = {
  revisionKey: readonly string[];
  dataKey: (revision: string) => readonly string[];
  revisionUrl: string;
  dataUrl: string;
  enabled?: boolean;
};

export function useMapData<T>({
  revisionKey,
  dataKey,
  revisionUrl,
  dataUrl,
  enabled = true,
}: UseMapDataOptions<T>) {
  const revisionQuery = useQuery<MapRevisionDto, AxiosError>({
    queryKey: revisionKey,
    queryFn: async () => {
      const { data } = await api.get<MapRevisionDto>(revisionUrl);
      return data;
    },
    enabled,
    staleTime: REVISION_STALE_MS,
    refetchOnWindowFocus: enabled,
  });

  const revision = revisionQuery.data?.revision;

  const dataQuery = useQuery<T, AxiosError>({
    queryKey: revision ? dataKey(revision) : [...dataKey('pending')],
    queryFn: async () => {
      const { data } = await api.get<T>(dataUrl);
      return data;
    },
    enabled: enabled && !!revision,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 24 * 60 * 60_000,
  });

  return {
    revision: revisionQuery.data,
    revisionLoading: revisionQuery.isLoading,
    revisionError: revisionQuery.isError,
    refetchRevision: revisionQuery.refetch,
    data: dataQuery.data,
    dataLoading: revisionQuery.isLoading || dataQuery.isLoading,
    dataError: revisionQuery.isError || dataQuery.isError,
    refetchData: async () => {
      await revisionQuery.refetch();
      await dataQuery.refetch();
    },
  };
}