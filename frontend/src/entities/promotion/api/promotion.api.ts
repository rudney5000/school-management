import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { PromoteDto, PromotionResult, Roster } from '@entities/promotion/model/types';

export class PromotionApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  roster(classId: string, year: string) {
    return this.handleRequest<Roster>(this._baseApi.get('/promotions', { classId, year }));
  }

  promote(dto: PromoteDto) {
    return this.handleRequest<PromotionResult>(this._baseApi.post('/promotions', dto));
  }
}

export const promotionApi = new PromotionApi();
