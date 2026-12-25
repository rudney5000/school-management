import { z } from 'zod';

const uuid = z.string().uuid();

/** An amount in the school's currency: positive, with at most two decimals. */
const amount = z
  .number()
  .positive('Amount must be positive')
  .max(1_000_000_000, 'Amount is too large')
  .refine((value) => Math.round(value * 100) === value * 100, 'At most two decimals');

/** A month (`YYYY-MM`), or `YEAR` for what is due once for the whole year. */
const feeTarget = z
  .string()
  .regex(/^(\d{4}-(0[1-9]|1[0-2])|YEAR)$/, 'Month must be YYYY-MM or YEAR');

export const createFeeItemSchema = z.object({
  label: z.string().trim().min(1).max(100),
  amount,
  /** Due every month of the school year, or once for the whole year. */
  frequency: z.enum(['MONTHLY', 'YEARLY']).default('MONTHLY'),
  /** The term the fee is due for; omitted for a fee of the whole year. */
  academicPeriodId: uuid.optional(),
  /** Whom it is asked from: everyone, the new students, or those who come back. */
  audience: z.enum(['ALL', 'NEW', 'RETURNING']).default('ALL'),
  /** What it is in, from the catalogue; the currency of the school when omitted. */
  currencyId: uuid.optional(),
});

export const updateFeeItemSchema = z.object({
  label: z.string().trim().min(1).max(100).optional(),
  amount: amount.optional(),
  frequency: z.enum(['MONTHLY', 'YEARLY']).optional(),
  academicPeriodId: uuid.nullable().optional(),
  audience: z.enum(['ALL', 'NEW', 'RETURNING']).optional(),
  /** Only to say what it already is: a line keeps its currency once it exists. */
  currencyId: uuid.optional(),
});

export const collectPaymentSchema = z.object({
  amount,
  /** What the money pays: one or several months, and/or the fees of the whole year. */
  months: z
    .array(feeTarget)
    .min(1)
    .max(14)
    .refine((list) => new Set(list).size === list.length, 'Each month once'),
  paymentDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
    .optional(),
  method: z.enum(['CASH', 'MOBILE_MONEY', 'BANK_TRANSFER', 'OTHER']).optional(),
  description: z.string().trim().max(300).optional(),
  /** The currency it is paid in: the one of the fees it pays. Their only one when omitted. */
  currencyId: uuid.optional(),
});

export const classQuerySchema = z.object({
  /** The month the list is read for; the whole year when omitted. */
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  subSchoolId: uuid.optional(),
  /** The currency the list is read in; the school's own when omitted. */
  currencyId: uuid.optional(),
});
export const accountQuerySchema = z.object({
  subSchoolId: uuid.optional(),
  /** The currency the account is read in; the school's own, or their only one, when omitted. */
  currencyId: uuid.optional(),
});
export const searchQuerySchema = z.object({
  q: z.string().trim().max(80).default(''),
  subSchoolId: uuid.optional(),
});

export const classParamsSchema = z.object({ classId: uuid });
export const studentParamsSchema = z.object({ studentId: uuid });
export const itemParamsSchema = z.object({ id: uuid });
export const paymentParamsSchema = z.object({ id: uuid });

export type CreateFeeItemDto = z.infer<typeof createFeeItemSchema>;
export type UpdateFeeItemDto = z.infer<typeof updateFeeItemSchema>;
export type CollectPaymentDto = z.infer<typeof collectPaymentSchema>;
