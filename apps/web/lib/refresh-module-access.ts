import type { QueryClient } from '@tanstack/react-query';

/** Reload menus and module flags after a delegation or access-rule change. */
export async function refreshModuleAccess(queryClient: QueryClient, churchId?: string | null) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['auth-me'] }),
    queryClient.invalidateQueries({ queryKey: ['module-grants-mine'] }),
    queryClient.invalidateQueries({ queryKey: ['platform-delegation-summary'] }),
    queryClient.invalidateQueries({ queryKey: ['platform-churches'] }),
    churchId
      ? queryClient.invalidateQueries({ queryKey: ['platform-church', churchId] })
      : Promise.resolve(),
    churchId
      ? queryClient.invalidateQueries({ queryKey: ['platform-module-grants', churchId] })
      : Promise.resolve(),
  ]);
}
