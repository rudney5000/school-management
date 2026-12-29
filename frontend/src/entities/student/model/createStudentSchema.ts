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

export type CreateStudentDto = z.infer<typeof createStudentSchema>;
/** What the edit form holds: an empty class id means no class. */
export type UpdateStudentFormValues = z.infer<typeof updateStudentSchema>;
// What the API takes: null takes the student out of their class, undefined leaves it as it is.
export type UpdateStudentDto = Omit<UpdateStudentFormValues, 'classId' | 'email' | 'matricule'> & {
  classId?: string | null;
  /** null takes the address away. */
  email?: string | null;
  matricule?: string | null;
};
