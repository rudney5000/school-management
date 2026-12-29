import { z } from 'zod';
import { getErrorMessage } from '@shared/lib';

export const studentBaseSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, getErrorMessage('validation.firstNameRequired'))
    .max(100, getErrorMessage('validation.maxLength100')),

  lastName: z
    .string()
    .trim()
    .min(1, getErrorMessage('validation.lastNameRequired'))
    .max(100, getErrorMessage('validation.maxLength100')),

  // Most students have no address: the field can stay empty.
  email: z
    .string()
    .trim()
    .email(getErrorMessage('validation.emailInvalid'))
    .optional()
    .or(z.literal('')),

  phone: z.string().max(20, getErrorMessage('validation.maxLength20')).optional().or(z.literal('')),

  address: z.string().max(255).optional().or(z.literal('')),

  gender: z.enum(['male', 'female'], {
    message: getErrorMessage('validation.genderRequired'),
  }),

  image: z.string().url().optional().or(z.literal('')),

  dateOfBirth: z.string().min(1, getErrorMessage('validation.dateOfBirthRequired')),

  birthPlace: z.string().trim().max(120).optional().or(z.literal('')),

  matricule: z.string().trim().max(40).optional().or(z.literal('')),

  nationality: z.string().trim().max(60).optional().or(z.literal('')),

  regime: z.enum(['day', 'boarding', 'half_boarding']).optional().or(z.literal('')),

  // "yes" / "no" in the form; empty when it is not said.
  stateAssigned: z.enum(['yes', 'no']).optional().or(z.literal('')),

  enrollmentDate: z.string().min(1, getErrorMessage('validation.enrollmentDateRequired')),

  isActive: z.boolean().optional(),
});

export const createStudentSchema = studentBaseSchema.extend({
  subSchoolId: z.string().uuid(),
  parentId: z.string().uuid().optional().or(z.literal('')),
  classId: z.string().uuid().optional().or(z.literal('')),
});

export const subSchoolQuerySchema = z.object({
  subSchoolId: z.string().uuid().optional(),
});

export const updateStudentSchema = createStudentSchema.partial();

/** What the add form holds: empty strings mean "not said", "yes" / "no" for the State placement. */
export type CreateStudentFormValues = z.infer<typeof createStudentSchema>;
/** What the API takes: what is not said is left out, the State placement is a boolean. */
export type CreateStudentDto = Omit<
  CreateStudentFormValues,
  'regime' | 'stateAssigned' | 'nationality' | 'matricule'
> & {
  matricule?: string;
  nationality?: string;
  regime?: 'day' | 'boarding' | 'half_boarding';
  stateAssigned?: boolean;
};

/** The civil fields of a form, as the API takes them: null takes the value away. */
export const civilFieldsOf = (values: {
  nationality?: string;
  regime?: string;
  stateAssigned?: string;
}) => ({
  nationality: values.nationality || null,
  regime: (values.regime || null) as 'day' | 'boarding' | 'half_boarding' | null,
  stateAssigned: values.stateAssigned ? values.stateAssigned === 'yes' : null,
});
/** What the edit form holds: an empty class id means no class. */
export type UpdateStudentFormValues = z.infer<typeof updateStudentSchema>;
// What the API takes: null takes the student out of their class, undefined leaves it as it is.
export type UpdateStudentDto = Omit<
  UpdateStudentFormValues,
  'classId' | 'email' | 'matricule' | 'nationality' | 'regime' | 'stateAssigned'
> & {
  classId?: string | null;
  /** null takes the address away. */
  email?: string | null;
  matricule?: string | null;
  nationality?: string | null;
  regime?: 'day' | 'boarding' | 'half_boarding' | null;
  stateAssigned?: boolean | null;
};
