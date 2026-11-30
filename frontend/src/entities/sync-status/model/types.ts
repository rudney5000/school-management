/** How a school server's sync with the cloud stands (backend: GET /api/sync/status). */
export type SyncStatus =
  | { enabled: false }
  | {
      enabled: true;
      state: 'idle' | 'sending' | 'offline' | 'blocked' | 'revoked';
      /** Changes waiting to go to the cloud. */
      pending: number;
      lastSuccessAt: string | null;
      /** Why sending stopped or failed last, in the cloud's words. */
      lastError: string | null;
    };
