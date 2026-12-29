import { z } from 'zod';

export const subSchoolQuerySchema = z.object({
  subSchoolId: z.string().uuid('Invalid sub-school ID'),
});

export const REGIMES = ['day', 'boarding', 'half_boarding'] as const;

export const createStudentSchema = z.object({
  subSchoolId: z.string().uuid('Invalid sub-school ID'),
  parentId: z.string().uuid('Invalid parent ID').optional(),
  /** Enrols the new student in this class as they are created. */
  classId: z.string().uuid('Invalid class ID').optional(),
  firstName: z.string().min(1, 'First name is required').max(100),
  lastName: z.string().min(1, 'Last name is required').max(100),
  /** Optional: most school lists have no address for a student. */
  email: z.string().trim().email('Invalid email address').optional(),
  phone: z.string().max(20).optional(),
  address: z.string().optional(),
  gender: z.enum(['male', 'female']),
  image: z.string().optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  birthPlace: z.string().trim().max(120).optional(),
  nationality: z.string().trim().min(1).max(60).optional(),
  regime: z.enum(REGIMES).optional(),
  stateAssigned: z.boolean().optional(),
  /** Left out, the server gives the next number of the campus. */
  matricule: z.string().trim().min(1).max(40).optional(),
  enrollmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  isActive: z.boolean().optional().default(true),
});

/**
 * A school's list of students, read from a spreadsheet (`table`: the first row apart, then the
 * rows) or from CSV text. The server finds the columns, reads the cells and says what is wrong.
 */
export const importStudentsSchema = z
  .object({
    subSchoolId: z.string().uuid('Invalid sub-school ID'),
    classId: z.string().uuid('Invalid class ID').optional(),
    /** Look and tell, create nothing; the screen asks this first. */
    dryRun: z.boolean().default(true),
    table: z
      .object({
        headers: z.array(z.string().max(200)).max(40),
        rows: z.array(z.array(z.string().max(500).nullable()).max(40)).max(1000),
      })
      .optional(),
    csv: z.string().max(1_500_000).optional(),
  })
  .refine((body) => (body.table === undefined) !== (body.csv === undefined), {
    message: 'Send the list as a table or as csv',
  });

export const updateStudentSchema = createStudentSchema
  .partial()
  .omit({ subSchoolId: true })
  // null takes the student out of their class, undefined leaves it as it is.
  .extend({
    classId: z.string().uuid('Invalid class ID').nullable().optional(),
    // null takes the address away.
    email: z.string().trim().email('Invalid email address').nullable().optional(),
    // null takes the number away; the school may give it again by hand or ask the server for one.
    matricule: z.string().trim().min(1).max(40).nullable().optional(),
    nationality: z.string().trim().min(1).max(60).nullable().optional(),
    regime: z.enum(REGIMES).nullable().optional(),
    stateAssigned: z.boolean().nullable().optional(),
  });

export const studentParamsSchema = z.object({
  id: z.string().uuid('Invalid student ID'),
});

export type SubSchoolQueryDto = z.infer<typeof subSchoolQuerySchema>;
export type CreateStudentDto = z.infer<typeof createStudentSchema>;
export type ImportStudentsDto = z.infer<typeof importStudentsSchema>;
export type UpdateStudentDto = z.infer<typeof updateStudentSchema>;
export type StudentParamsDto = z.infer<typeof studentParamsSchema>;
