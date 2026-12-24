export type FeeStatus = 'paid' | 'partial' | 'unpaid';

export const PAYMENT_METHODS = ['CASH', 'MOBILE_MONEY', 'BANK_TRANSFER', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** A fee is due every month of the school year, or once for the whole year. */
export type FeeFrequency = 'MONTHLY' | 'YEARLY';

/** Whom a fee is asked from: everyone, the new students, or those who come back. */
export const FEE_AUDIENCES = ['ALL', 'NEW', 'RETURNING'] as const;
export type FeeAudience = (typeof FEE_AUDIENCES)[number];

/** What a payment pays besides the months: the fees of the whole year (registration…). */
export const YEAR = 'YEAR';

/** One fee of a class: what every student enrolled in it owes. */
export interface FeeItem {
  id: string;
  classId: string;
  label: string;
  amount: number;
  frequency: FeeFrequency;
  audience: FeeAudience;
  academicPeriodId: string | null;
}

/** What a student owes, has paid and still owes. */
export interface StudentFee {
  studentId: string;
  firstName: string;
  lastName: string;
  due: number;
  paid: number;
  balance: number;
  status: FeeStatus;
}

export interface ClassFees {
  class: { id: string; name: string };
  /** The school's currency as it is written (FCFA, FC…); empty when its country is not known. */
  currency: string;
  /** The months of the school year, `YYYY-MM`, oldest first. */
  months: string[];
  /** The month the students are read for; null for the whole year. */
  month: string | null;
  items: FeeItem[];
  students: StudentFee[];
  totals: { due: number; paid: number; balance: number };
}

export interface MonthFee {
  month: string;
  due: number;
  paid: number;
  status: FeeStatus;
}

/** One receipt: the payments taken at once, for one or several months. */
export interface FeeReceipt {
  id: string;
  amount: number;
  /** PAID counts; REFUNDED was taken by mistake and given back. */
  status: 'PAID' | 'REFUNDED' | 'PENDING' | 'FAILED';
  method: PaymentMethod | null;
  paymentDate: string;
  description: string | null;
  /** `YYYY-MM`, or `YEAR` for the fees of the whole year. */
  months: string[];
}

export interface StudentAccount {
  student: { id: string; firstName: string; lastName: string };
  currency: string;
  months: MonthFee[];
  /** What is due once a year, or null when there is none. */
  yearly: { due: number; paid: number; status: FeeStatus } | null;
  lines: Array<{
    id: string;
    label: string;
    amount: number;
    frequency: FeeFrequency;
    className: string;
  }>;
  receipts: FeeReceipt[];
  due: number;
  paid: number;
  balance: number;
  status: FeeStatus;
}

export interface AddFeeItemDto {
  label: string;
  amount: number;
  frequency: FeeFrequency;
  audience?: FeeAudience;
  academicPeriodId?: string;
}

export interface CollectPaymentDto {
  amount: number;
  /** The months it pays (`YYYY-MM`), and `YEAR` for the fees of the whole year. */
  months: string[];
  /** `YYYY-MM-DD`; today when omitted. */
  paymentDate?: string;
  method?: PaymentMethod;
  description?: string;
}

/** The payment just taken, and what is left once it is counted. */
export interface CollectedPayment {
  receiptId: string;
  amount: number;
  months: string[];
  paymentDate: string;
  method: PaymentMethod | null;
  description: string | null;
  balance: number;
}

export interface StudentHit {
  id: string;
  firstName: string;
  lastName: string;
  classes: string[];
}
