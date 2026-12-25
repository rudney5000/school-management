import type { CurrencyRef } from '@entities/currency/model/types';
import type { PaymentMethod } from '@entities/fee';

/** What a school spends money on. */
export const EXPENSE_CATEGORIES = [
  'SUPPLIES',
  'MAINTENANCE',
  'UTILITIES',
  'SALARIES',
  'TRANSPORT',
  'EVENTS',
  'TAXES',
  'OTHER',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** A payment with no method written is counted apart: it is not known to be cash. */
export type ReceiptMethod = PaymentMethod | 'UNSPECIFIED';

export interface Expense {
  id: string;
  /** The day it was spent, `YYYY-MM-DD`. */
  expenseDate: string;
  category: ExpenseCategory;
  label: string;
  amount: number;
  /** What the amount is in, as it is written (FC, $…). */
  currency: string;
  currencyId: string | null;
  method: PaymentMethod;
  payee: string | null;
  createdAt: string;
  voidedAt: string | null;
  voidReason: string | null;
}

export interface CreateExpenseDto {
  expenseDate?: string;
  category: ExpenseCategory;
  label: string;
  amount: number;
  method?: PaymentMethod;
  payee?: string;
  /** From the catalogue; the school's own when omitted. */
  currencyId?: string;
}

/** What came in and went out over a period, day by day, with the cash on its own. */
export interface Journal {
  from: string;
  to: string;
  /** The currency the journal is kept in, as it is written (FC, $…). */
  currency: string;
  currencyId: string | null;
  /** The currencies something was received or spent in: a journal is kept for each. */
  currencies: CurrencyRef[];
  receipts: { total: number; byMethod: Record<ReceiptMethod, number> };
  expenses: { total: number; byCategory: Record<ExpenseCategory, number> };
  balance: number;
  opening: number;
  closing: number;
  cash: { opening: number; receipts: number; expenses: number; closing: number };
  days: { date: string; receipts: number; expenses: number; balance: number }[];
}
