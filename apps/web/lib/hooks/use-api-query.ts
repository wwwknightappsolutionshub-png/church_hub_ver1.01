import { useQuery, UseQueryOptions } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { api } from '@/lib/api';
import { isApiNetworkError } from '@/lib/api-reachability';

export function useApiQuery<T>(
  key: string[],
  url: string,
  options?: Omit<UseQueryOptions<T, AxiosError>, 'queryKey' | 'queryFn'>,
) {
  const { retry: retryOption, throwOnError, staleTime, ...rest } = options ?? {};

  return useQuery<T, AxiosError>({
    queryKey: key,
    queryFn: async () => {
      const { data } = await api.get<T>(url);
      return data;
    },
    staleTime: staleTime ?? 30_000,
    ...rest,
    throwOnError: throwOnError ?? false,
    retry: (count, err) => {
      if (isApiNetworkError(err)) return false;
      if (typeof retryOption === 'function') {
        return retryOption(count, err);
      }
      if (retryOption === false) return false;
      if (typeof retryOption === 'number') return count < retryOption;
      return count < 1;
    },
  });
}

export function useApiMutation<TBody, TResult>(
  method: 'post' | 'patch' | 'put' | 'delete',
  url: string | ((body: TBody) => string),
) {
  return async (body?: TBody): Promise<TResult> => {
    const endpoint = typeof url === 'function' ? url(body as TBody) : url;
    const { data } = await api[method]<TResult>(endpoint, body);
    return data;
  };
}