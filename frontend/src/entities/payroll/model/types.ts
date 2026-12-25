import type { CurrencyRef } from '@entities/currency/model/types';
import type { PaymentMethod } from '@entities/fee';

export type PayrollStatus = 'PENDING' | 'PAID' | 'CANCELLED';

/** The pay of one person for one month. */
export interface PayrollLine {
  id: string;
  /** `YYYY-MM`. */
  month: string;
  kind: 'teacher' | 'worker';
  name: string;
  /** The job of a worker; a teacher has none. */
  jobTitle: string | null;
  baseAmount: number;
  bonus: number;
  deduction: number;
  /** The net: what is paid. */
  amount: number;
  /** What the amounts of the line are in; null for a school without a catalogue currency. */
  currencyId: string | null;
  note: string | null;
  status: PayrollStatus;
  method: PaymentMethod | null;
  paidAt: string | null;
  cancelReason: string | null;
}

export interface Payroll {
  month: string;
  /** The currency the month is read in, as it is written (FC, $…). */
  currency: string;
  currencyId: string | null;
  /** The currencies some line is in: pay of two of them is never added. */
  currencies: CurrencyRef[];
  lines: PayrollLine[];
  /** A cancelled line is not counted. */
  totals: { net: number; paid: number; pending: number };
}

export interface UpdatePayrollDto {
  baseAmount?: number;
  bonus?: number;
  deduction?: number;
  note?: string;
  /** What the line is paid in, from the catalogue; changes while the line waits. */
  currencyId?: string;
  /** Keep the base as the monthly salary of this person, for the months to come. */
  saveAsSalary?: boolean;
}

export interface PayPayrollDto {
  method?: PaymentMethod;
  /** The day it was paid, `YYYY-MM-DD`; today when it is not given. */
  paymentDate?: string;
}
