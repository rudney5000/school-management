import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { SchoolSignupInput } from '@entities/school-signup/model/types';

export class SchoolSignupApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  submit(input: SchoolSignupInput) {
    return this.handleRequest<{ reference: string }>(this._baseApi.post('/school-signups', input));
  }
}

export const schoolSignupApi = new SchoolSignupApi();
