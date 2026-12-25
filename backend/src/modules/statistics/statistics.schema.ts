import { z } from 'zod';

export const enrollmentQuerySchema = z.object({
  /** A school year as `2026-2027`; the current one when omitted. */
  year: z
    .string()
    .regex(/^\d{4}-\d{4}$/, 'Year must be YYYY-YYYY')
    .refine((value) => Number(value.slice(5)) === Number(value.slice(0, 4)) + 1, {
      message: 'The second year must follow the first',
    })
    .optional(),
});

/** The attendance is read over a school year, as the headcount is. */
export const attendanceQuerySchema = enrollmentQuerySchema;

/** The results are read over a school year, as the headcount is. */
export const resultsQuerySchema = enrollmentQuerySchema;
/** The collection is read in one currency: the school's own when none is named. */
export const feesQuerySchema = enrollmentQuerySchema.extend({
  currencyId: z.string().uuid().optional(),
});
export const feesExportQuerySchema = feesQuerySchema.extend({
  locale: z.enum(['fr', 'en', 'ru', 'ln']).default('fr'),
});

/** The staff is read as it is today; its attendance over a school year. */
export const teachersQuerySchema = enrollmentQuerySchema;

export const enrollmentExportQuerySchema = enrollmentQuerySchema.extend({
  /** The language of the sheet names and headings. */
  locale: z.enum(['fr', 'en', 'ru', 'ln']).default('fr'),
});

export type EnrollmentQuery = z.infer<typeof enrollmentQuerySchema>;
