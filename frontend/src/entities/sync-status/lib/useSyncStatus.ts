import { useQuery } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { syncStatusApi } from '@entities/sync-status/api/sync-status.api';
import type { SyncStatus } from '@entities/sync-status/model/types';

/** The request reached no server: the school's server is off or out of reach. */
export class ServerUnreachable extends Error {}

/**
 * The sync status of the school's server this workstation uses, read every
 * 30 s and when the app comes back to the front (ADR-010 D6).
 */
export function useSyncStatus(enabled: boolean) {
  return useQuery<SyncStatus, Error>({
    queryKey: ['sync-status'],
    queryFn: async () => {
      const response = await syncStatusApi.get();
      if (response.IsSuccess) return response.result as SyncStatus;
      const error = response.result as CommonError;
      // No HTTP answer at all: nothing is listening at the server's address.
      // (StatusCode would say 500 then, as for a real server error.)
      if (!(error.data as { response?: unknown } | null)?.response) {
        throw new ServerUnreachable(error.Message);
      }
      throw new Error(error.Message);
    },
    enabled,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
}
