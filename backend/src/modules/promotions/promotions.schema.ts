import { z } from 'zod';

/** A school year as `2026-2027`, whose second year follows the first. */
const schoolYear = z
  .string()
  .regex(/^\d{4}-\d{4}$/, 'Year must be YYYY-YYYY')
  .refine((value) => Number(value.slice(5)) === Number(value.slice(0, 4)) + 1, {
    message: 'The second year must follow the first',
  });

export const rosterQuerySchema = z.object({
  classId: z.string().uuid(),
  /** The year that is ending. */
  year: schoolYear,
});

export const promoteSchema = z
  .object({
    /** The year that is ending: its students are the ones who can move on. */
    year: schoolYear,
    fromClassId: z.string().uuid(),
    /**
     * Who continues, and into which class. A student who repeats goes back to the same class.
     */
    moves: z
      .array(z.object({ studentId: z.string().uuid(), toClassId: z.string().uuid() }))
      .max(500)
      .default([]),
    /** Who does not continue: they graduate or they leave, and keep their history. */
    departures: z
      .array(z.object({ studentId: z.string().uuid(), outcome: z.enum(['graduated', 'left']) }))
      .max(500)
      .default([]),
  })
  .refine((dto) => dto.moves.length + dto.departures.length > 0, {
    message: 'At least one student',
  })
  .refine(
    (dto) => {
      const ids = [...dto.moves, ...dto.departures].map((entry) => entry.studentId);
      return new Set(ids).size === ids.length;
    },
    { message: 'Each student once' },
  );

export type RosterQuery = z.infer<typeof rosterQuerySchema>;
export type PromoteDto = z.infer<typeof promoteSchema>;
