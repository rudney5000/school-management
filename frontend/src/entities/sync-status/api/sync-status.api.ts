import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { SyncStatus } from '@entities/sync-status/model/types';

export class SyncStatusApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  get() {
    return this.handleRequest<SyncStatus>(this._baseApi.get('/sync/status'));
  }
}

export const syncStatusApi = new SyncStatusApi();
