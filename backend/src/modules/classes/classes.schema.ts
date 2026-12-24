import { z } from 'zod';

export const subSchoolQuerySchema = z.object({
  subSchoolId: z.string().uuid('Invalid sub-school ID'),
});

export const CLASS_CYCLES = ['preschool', 'primary', 'lower_secondary', 'upper_secondary'] as const;

/** The series as it was written, trimmed; an empty one reads as none. */
const series = z
  .string()
  .trim()
  .max(20)
  .nullable()
  .optional()
  .transform((value) => (value ? value : value === undefined ? undefined : null));

export const createClassSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  gradeLevel: z.string().max(50).optional(),
  series,
  cycle: z.enum(CLASS_CYCLES).nullable().optional(),
  capacity: z.number().int().positive().optional().default(30),
  subSchoolId: z.string().uuid('Invalid sub-school ID'),
});

/**
 * A coefficient: positive, under 100, with at most two decimals. `null` takes it away, and none
 * leaves the one in place (a new subject then starts with none).
 */
export const setClassCourseSchema = z.object({
  coefficient: z
    .number()
    .positive()
    .lt(100)
    .refine((value) => Math.round(value * 100) === value * 100, 'At most two decimals')
    .nullable()
    .optional(),
  /** The teacher of the subject in this class. `null` goes back to the teacher of the subject. */
  teacherId: z.string().uuid('Invalid teacher ID').nullable().optional(),
});

export const copyClassCoursesSchema = z.object({
  fromClassId: z.string().uuid('Invalid class ID'),
});

export const classCourseParamsSchema = z.object({
  id: z.string().uuid('Invalid class ID'),
  courseId: z.string().uuid('Invalid course ID'),
});

export const updateClassSchema = createClassSchema.partial().omit({ subSchoolId: true });

export const classParamsSchema = z.object({
  id: z.string().uuid('Invalid class ID'),
});

export type SubSchoolQueryDto = z.infer<typeof subSchoolQuerySchema>;
export type CreateClassDto = z.infer<typeof createClassSchema>;
export type UpdateClassDto = z.infer<typeof updateClassSchema>;
export type ClassParamsDto = z.infer<typeof classParamsSchema>;
