import { z } from 'zod';

/** The roles a director hands to a member of the staff: the others come with the school itself. */
export const STAFF_ROLES = ['secretary', 'treasurer', 'worker'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

const uuid = z.string().uuid();

export const campusQuerySchema = z.object({ subSchoolId: uuid.optional() });

export const createStaffAccountSchema = z
  .object({
    workerId: uuid,
    role: z.enum(STAFF_ROLES),
    /** What the person signs in with; the email of their staff record when left out. */
    identifier: z
      .object({
        type: z.enum(['email', 'phone', 'username']),
        value: z.string().trim().min(3).max(255),
      })
      .strict()
      .optional(),
  })
  .strict();

export const changeRoleSchema = z.object({ role: z.enum(STAFF_ROLES) }).strict();

export const accountParamsSchema = z.object({ userId: uuid });

export type CreateStaffAccountDto = z.infer<typeof createStaffAccountSchema>;
