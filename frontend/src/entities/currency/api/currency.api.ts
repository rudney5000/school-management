import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type {
  CreateCurrencyInput,
  Currency,
  UpdateCurrencyInput,
} from '@entities/currency/model/types';

export class CurrencyApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  /** What a school can pick; with `all`, the platform also gets the ones turned off. */
  list(all = false) {
    return this.handleRequest<Currency[]>(
      this._baseApi.get('/currencies', all ? { all: 'true' } : undefined),
    );
  }

  // The routes below are the platform's: they need the super_admin role.

  create(input: CreateCurrencyInput) {
    return this.handleRequest<Currency>(this._baseApi.post('/currencies', input));
  }

  update(id: string, input: UpdateCurrencyInput) {
    return this.handleRequest<Currency>(
      this._baseApi.patch(`/currencies/${encodeURIComponent(id)}`, input),
    );
  }

  remove(id: string) {
    return this.handleRequest<void>(
      this._baseApi.delete(`/currencies/${encodeURIComponent(id)}`),
      undefined,
    );
  }
}

export const currencyApi = new CurrencyApi();
