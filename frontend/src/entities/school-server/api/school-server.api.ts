import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { ActivationCode, SchoolServerStatus } from '@entities/school-server/model/types';

const scope = (subSchoolId?: string) => (subSchoolId ? { subSchoolId } : undefined);

export class SchoolServerApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  status(subSchoolId?: string) {
    return this.handleRequest<SchoolServerStatus>(
      this._baseApi.get('/school-servers', scope(subSchoolId)),
    );
  }

  generateCode(subSchoolId?: string) {
    return this.handleRequest<ActivationCode>(
      this._baseApi.post('/school-servers/activation-codes', undefined, scope(subSchoolId)),
    );
  }

  revoke(subSchoolId?: string) {
    return this.handleRequest<void>(
      this._baseApi.post('/school-servers/revoke', undefined, scope(subSchoolId)),
    );
  }
}

export const schoolServerApi = new SchoolServerApi();
