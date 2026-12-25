import { z } from 'zod';
import { METHODS } from '@/modules/cash/cash.schema';

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'A month is written YYYY-MM');

/** A real calendar day, `YYYY-MM-DD`. */
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'A day is written YYYY-MM-DD')
  .refine(
    (value) => {
      const at = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value;
    },
    { message: 'Not a day of the calendar' },
  );

/** An amount in the school's currency: not negative, with at most two decimals. */
const amount = z
  .number()
  .min(0, 'Amount cannot be negative')
  .max(1_000_000_000, 'Amount is too large')
  .refine((value) => Math.round(value * 100) === value * 100, 'At most two decimals');

export const monthQuerySchema = z.object({
  month,
  /** The currency the month is read in; the school's own when omitted. */
  currencyId: z.string().uuid().optional(),
});
export const generateSchema = z.object({ month });
export const payrollParamsSchema = z.object({ id: z.string().uuid() });

export const updatePayrollSchema = z
  .object({
    baseAmount: amount.optional(),
    bonus: amount.optional(),
    deduction: amount.optional(),
    note: z.string().trim().max(300).optional(),
    /** What the line is paid in, from the catalogue; it can change while the line waits. */
    currencyId: z.string().uuid().optional(),
    /** Keep the base as the monthly salary of this person, for the months to come. */
    saveAsSalary: z.boolean().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Nothing to change',
  });

export const payPayrollSchema = z.object({
  method: z.enum(METHODS).default('CASH'),
  /** The day the salary was paid; today when it is not given. */
  paymentDate: day.optional(),
});

export const cancelPayrollSchema = z.object({ reason: z.string().trim().min(3).max(200) });

export type UpdatePayrollDto = z.infer<typeof updatePayrollSchema>;
export type PayPayrollDto = z.infer<typeof payPayrollSchema>;
