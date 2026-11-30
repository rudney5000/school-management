import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { HistoryPage } from '@entities/data-history/model/types';

export class DataHistoryApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  list(subSchoolId: string, page: number) {
    return this.handleRequest<HistoryPage>(
      this._baseApi.get('/data-history', { subSchoolId, page }),
    );
  }
}

export const dataHistoryApi = new DataHistoryApi();
