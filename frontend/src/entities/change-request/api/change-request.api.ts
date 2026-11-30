import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type {
  ChangeRequest,
  ChangeRequestContext,
  ChangeTarget,
  ChangeTargetName,
  CreateChangeRequestDto,
  DecideChangeRequestDto,
} from '@entities/change-request/model/types';

export class ChangeRequestApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  context(subSchoolId: string) {
    return this.handleRequest<ChangeRequestContext>(
      this._baseApi.get('/change-requests/context', { subSchoolId }),
    );
  }

  list(subSchoolId: string) {
    return this.handleRequest<ChangeRequest[]>(
      this._baseApi.get('/change-requests', { subSchoolId }),
    );
  }

  targets(subSchoolId: string, tableName: ChangeTargetName, studentId: string) {
    return this.handleRequest<ChangeTarget[]>(
      this._baseApi.get('/change-requests/targets', { subSchoolId, tableName, studentId }),
    );
  }

  create(subSchoolId: string, payload: CreateChangeRequestDto) {
    return this.handleRequest<ChangeRequest>(
      this._baseApi.post('/change-requests', payload, { subSchoolId }),
    );
  }

  decide(subSchoolId: string, id: string, payload: DecideChangeRequestDto) {
    return this.handleRequest<ChangeRequest>(
      this._baseApi.post(`/change-requests/${id}/decision`, payload, { subSchoolId }),
    );
  }
}

export const changeRequestApi = new ChangeRequestApi();
