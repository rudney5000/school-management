import { z } from 'zod';

/** The ISO 4217 code: three capital letters. */
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Three letters, such as CDF or USD');

export const createCurrencySchema = z
  .object({
    code,
    name: z.string().trim().min(1).max(80),
    symbol: z.string().trim().min(1).max(8),
    isActive: z.boolean().default(true),
  })
  .strict();

/** The code is what bills were written in: it is not changed, only the way it is shown. */
export const updateCurrencySchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    symbol: z.string().trim().min(1).max(8).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const currencyParamsSchema = z.object({ id: z.string().uuid('Invalid currency ID') });

export const currencyListQuerySchema = z.object({
  /** For the platform, who also sees the ones turned off. */
  all: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

export const countryParamsSchema = z.object({ countryId: z.string().uuid('Invalid country ID') });

/** The currency a country's schools bill in by default; null takes it away. */
export const countryCurrencySchema = z
  .object({ currencyId: z.string().uuid().nullable() })
  .strict();

export type CreateCurrencyDto = z.infer<typeof createCurrencySchema>;
export type UpdateCurrencyDto = z.infer<typeof updateCurrencySchema>;
