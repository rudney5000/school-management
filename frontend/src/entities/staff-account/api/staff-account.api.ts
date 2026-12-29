import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type {
  CreateStaffAccountDto,
  HandoverCode,
  StaffMember,
  StaffRole,
} from '@entities/staff-account/model/types';

const id = (value: string) => encodeURIComponent(value);

export class StaffAccountApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  list() {
    return this.handleRequest<StaffMember[]>(this._baseApi.get('/staff-accounts'));
  }

  create(dto: CreateStaffAccountDto) {
    return this.handleRequest<{ member: StaffMember } & HandoverCode>(
      this._baseApi.post('/staff-accounts', dto),
    );
  }

  newCode(userId: string) {
    return this.handleRequest<HandoverCode>(
      this._baseApi.post(`/staff-accounts/${id(userId)}/code`),
    );
  }

  changeRole(userId: string, role: StaffRole) {
    return this.handleRequest<undefined>(
      this._baseApi.patch(`/staff-accounts/${id(userId)}`, { role }),
      () => undefined,
    );
  }

  setActive(userId: string, active: boolean) {
    return this.handleRequest<undefined>(
      this._baseApi.post(`/staff-accounts/${id(userId)}/${active ? 'activate' : 'deactivate'}`),
      () => undefined,
    );
  }
}

export const staffAccountApi = new StaffAccountApi();
