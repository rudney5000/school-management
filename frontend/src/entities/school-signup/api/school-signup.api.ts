import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type {
  AcceptedSignup,
  AcceptSignupInput,
  AccessCode,
  AddedPlace,
  SchoolSignupInput,
  SignupDetail,
  SignupRequest,
  SignupStatus,
} from '@entities/school-signup/model/types';

export class SchoolSignupApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  places(country: string) {
    return this.handleRequest<AddedPlace[]>(
      this._baseApi.get('/school-signups/places', { country }),
    );
  }

  submit(input: SchoolSignupInput) {
    return this.handleRequest<{ reference: string }>(this._baseApi.post('/school-signups', input));
  }

  // The routes below are the platform's: they need the super_admin role.

  list(status?: SignupStatus) {
    return this.handleRequest<SignupRequest[]>(
      this._baseApi.get('/school-signups', status ? { status } : undefined),
    );
  }

  pendingCount() {
    return this.handleRequest<{ pending: number }>(this._baseApi.get('/school-signups/count'));
  }

  get(id: string) {
    return this.handleRequest<SignupDetail>(this._baseApi.get(`/school-signups/${id}`));
  }

  accept(id: string, input: AcceptSignupInput) {
    return this.handleRequest<AcceptedSignup>(
      this._baseApi.post(`/school-signups/${id}/accept`, input),
    );
  }

  reject(id: string, reason: string) {
    return this.handleRequest<{ rejected: true }>(
      this._baseApi.post(`/school-signups/${id}/reject`, { reason }),
    );
  }

  renewAccessCode(id: string) {
    return this.handleRequest<AccessCode>(this._baseApi.post(`/school-signups/${id}/access-code`));
  }
}

export const schoolSignupApi = new SchoolSignupApi();
