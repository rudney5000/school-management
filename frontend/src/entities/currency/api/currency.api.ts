import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type {
  CountryCurrency,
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

  countries() {
    return this.handleRequest<CountryCurrency[]>(this._baseApi.get('/currencies/countries'));
  }

  /** The currency the schools of a country bill in by default; null takes it away. */
  setCountryCurrency(countryId: string, currencyId: string | null) {
    return this.handleRequest<CountryCurrency>(
      this._baseApi.put(`/currencies/countries/${encodeURIComponent(countryId)}`, { currencyId }),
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
