import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { CouncilDecision, SetDecisionDto } from '@entities/council/model/types';

const id = (value: string) => encodeURIComponent(value);

export class CouncilApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  ofClass(periodId: string, classId: string) {
    return this.handleRequest<CouncilDecision[]>(
      this._baseApi.get(`/council/periods/${id(periodId)}/classes/${id(classId)}`),
    );
  }

  set(periodId: string, studentId: string, dto: SetDecisionDto) {
    return this.handleRequest<CouncilDecision | null>(
      this._baseApi.put(`/council/periods/${id(periodId)}/students/${id(studentId)}`, dto),
    );
  }

  /** Gives one decision to every student of the class who has none for the term. */
  fill(periodId: string, classId: string, decision: string) {
    return this.handleRequest<{ filled: number }>(
      this._baseApi.post(`/council/periods/${id(periodId)}/classes/${id(classId)}/fill`, {
        decision,
      }),
    );
  }
}

export const councilApi = new CouncilApi();
