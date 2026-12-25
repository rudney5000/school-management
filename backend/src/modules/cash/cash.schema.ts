import { z } from 'zod';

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

export const METHODS = ['CASH', 'MOBILE_MONEY', 'BANK_TRANSFER', 'OTHER'] as const;

/** A real calendar day, `YYYY-MM-DD`: February 30th is refused. */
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

/** An amount in the school's currency: positive, with at most two decimals. */
const amount = z
  .number()
  .positive('Amount must be positive')
  .max(1_000_000_000, 'Amount is too large')
  .refine((value) => Math.round(value * 100) === value * 100, 'At most two decimals');

export const createExpenseSchema = z.object({
  /** The day it was spent; today when it is not given. */
  expenseDate: day.optional(),
  category: z.enum(EXPENSE_CATEGORIES),
  label: z.string().trim().min(1).max(200),
  amount,
  method: z.enum(METHODS).default('CASH'),
  payee: z.string().trim().min(1).max(150).optional(),
  /** What it is in, from the catalogue; the currency of the school when omitted. */
  currencyId: z.string().uuid().optional(),
});

export const expenseQuerySchema = z.object({
  from: day.optional(),
  to: day.optional(),
  category: z.enum(EXPENSE_CATEGORIES).optional(),
  /** The currency the list is read in; the school's own when omitted. */
  currencyId: z.string().uuid().optional(),
  includeVoided: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

export const expenseParamsSchema = z.object({ id: z.string().uuid() });

export const voidExpenseSchema = z.object({ reason: z.string().trim().min(3).max(200) });

const periodRules = <T extends z.ZodTypeAny>(schema: T) =>
  schema
    .refine((q: { from: string; to: string }) => q.from <= q.to, {
      message: 'The period ends before it starts',
    })
    .refine(
      (q: { from: string; to: string }) =>
        (Date.parse(`${q.to}T00:00:00Z`) - Date.parse(`${q.from}T00:00:00Z`)) / 86_400_000 < 366,
      { message: 'A journal covers one year at most' },
    );

export const journalQuerySchema = periodRules(
  z.object({ from: day, to: day, currencyId: z.string().uuid().optional() }),
);

export const journalExportQuerySchema = periodRules(
  z.object({
    from: day,
    to: day,
    currencyId: z.string().uuid().optional(),
    locale: z.enum(['fr', 'en', 'ru', 'ln']).default('fr'),
  }),
);

export type CreateExpenseDto = z.infer<typeof createExpenseSchema>;
export type ExpenseQuery = z.infer<typeof expenseQuerySchema>;
export type JournalQuery = { from: string; to: string; currencyId?: string };
