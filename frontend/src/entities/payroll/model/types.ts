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
  note: string | null;
  status: PayrollStatus;
  method: PaymentMethod | null;
  paidAt: string | null;
  cancelReason: string | null;
}

export interface Payroll {
  month: string;
  /** The currency of the school as it is written; empty when its country is not known. */
  currency: string;
  lines: PayrollLine[];
  /** A cancelled line is not counted. */
  totals: { net: number; paid: number; pending: number };
}

export interface UpdatePayrollDto {
  baseAmount?: number;
  bonus?: number;
  deduction?: number;
  note?: string;
  /** Keep the base as the monthly salary of this person, for the months to come. */
  saveAsSalary?: boolean;
}

export interface PayPayrollDto {
  method?: PaymentMethod;
  /** The day it was paid, `YYYY-MM-DD`; today when it is not given. */
  paymentDate?: string;
}
