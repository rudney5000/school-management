import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { GradingOverview, GradingScale, GradingScope } from '@entities/grading/model/types';

export class GradingApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  overview(subSchoolId: string) {
    return this.handleRequest<GradingOverview>(this._baseApi.get('/grading', { subSchoolId }));
  }

  /** The scale in force, readable by whoever sees results. */
  scale(subSchoolId: string) {
    return this.handleRequest<GradingScale>(this._baseApi.get('/grading/scale', { subSchoolId }));
  }

  /** `settings: null` gives up this scale and follows the one above. */
  save(subSchoolId: string, scope: GradingScope, settings: GradingScale | null) {
    return this.handleRequest<GradingOverview>(
      this._baseApi.put(`/grading?subSchoolId=${encodeURIComponent(subSchoolId)}`, {
        scope,
        settings,
      }),
    );
  }
}

export const gradingApi = new GradingApi();
