import { z } from 'zod';

export const classParamsSchema = z.object({ classId: z.string().uuid() });
export const cardParamsSchema = z.object({ id: z.string().uuid() });

/** The students to print the cards of: a class at most, and a sheet holds a few. */
export const issueCardsSchema = z.object({
  studentIds: z.array(z.string().uuid()).min(1).max(100),
});

export type IssueCardsDto = z.infer<typeof issueCardsSchema>;
