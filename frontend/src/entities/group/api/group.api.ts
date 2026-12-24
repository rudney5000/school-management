import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { GroupOverview } from '@entities/group/model/types';

export class GroupApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  overview(year: string) {
    return this.handleRequest<GroupOverview>(this._baseApi.get('/group/overview', { year }));
  }
}

export const groupApi = new GroupApi();
