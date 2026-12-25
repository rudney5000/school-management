/** A currency a school can bill in (backend: /api/currencies), kept by the platform. */
export interface Currency {
  id: string;
  /** ISO 4217: CDF, USD, XAF… */
  code: string;
  name: string;
  /** How an amount is written: FC, $, FCFA… */
  symbol: string;
  isActive: boolean;
}

/** A country and the currency its schools bill in by default (none: the platform has not said). */
export interface CountryCurrency {
  id: string;
  name: string;
  /** ISO 3166-1 alpha-3. */
  code: string;
  currencyId: string | null;
}

export interface CreateCurrencyInput {
  code: string;
  name: string;
  symbol: string;
  isActive?: boolean;
}

/** The code is not changed: what was billed in it keeps its meaning. */
export interface UpdateCurrencyInput {
  name?: string;
  symbol?: string;
  isActive?: boolean;
}

/** A currency as an amount shows it; `id` is null for a school that has none in the catalogue. */
export interface CurrencyRef {
  id: string | null;
  code: string;
  symbol: string;
}
