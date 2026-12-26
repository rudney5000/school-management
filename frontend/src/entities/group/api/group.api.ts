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

  /** The overview as a spreadsheet, headed in the language given. */
  async overviewSheet(year: string, locale: string): Promise<Blob> {
    const response = await this._baseApi.axiosInstance.get('/group/overview/export', {
      params: { year, locale },
      responseType: 'blob',
    });
    return response.data as Blob;
  }
}

export const groupApi = new GroupApi();
