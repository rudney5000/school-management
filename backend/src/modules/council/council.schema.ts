import { z } from 'zod';

const uuid = z.string().uuid();

/** One line, as the school writes it: it is printed on the report card as it stands. */
const decision = z
  .string()
  .transform((text) => text.replace(/\s+/g, ' ').trim())
  .pipe(z.string().max(100));

export const classPeriodParamsSchema = z.object({ periodId: uuid, classId: uuid });
export const studentPeriodParamsSchema = z.object({ periodId: uuid, studentId: uuid });

/** Both empty takes the decision away. */
export const setDecisionSchema = z.object({
  decision: decision.default(''),
  remark: z
    .string()
    .transform((text) => text.trim())
    .pipe(z.string().max(500))
    .default(''),
});

export const fillDecisionSchema = z.object({
  decision: decision.pipe(z.string().min(1)),
});

export type SetDecisionDto = z.infer<typeof setDecisionSchema>;
export type FillDecisionDto = z.infer<typeof fillDecisionSchema>;
