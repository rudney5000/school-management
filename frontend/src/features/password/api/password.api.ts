import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { CommonError } from '@shared/helperClass/CommonError';
import type { AuthTokensDto } from '@features/auth/model/dto/AuthTokensDto';

export interface ResetCode {
  code: string;
  expiresAt: string;
}

class PasswordApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  /** A one-time code for someone of the director's school; shown once. */
  resetCode(identifier: string) {
    return this.handleRequest<ResetCode>(
      this._baseApi.post('/auth/password-reset-codes', { identifier }),
    );
  }

  /** Public: the code is the permission. */
  resetPassword(payload: { identifier: string; code: string; password: string }) {
    return this.handleRequest<void>(this._baseApi.post('/auth/reset-password', payload));
  }

  /** The signed-in person's own password; answers with tokens that keep this session going. */
  change(currentPassword: string, password: string) {
    return this.handleRequest<AuthTokensDto>(
      this._baseApi.post('/auth/change-password', { currentPassword, password }),
    );
  }
}

export const passwordApi = new PasswordApi();

/** The result of a call, or the server's own message as an error. */
export async function unwrap<T>(
  request: Promise<{ IsSuccess: boolean; result: unknown }>,
): Promise<T> {
  const response = await request;
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}
