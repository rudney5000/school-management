import { z } from 'zod';

export const loginSchema = z.object({
  identifier: z.string().min(1, 'login.identifier_required'),
  password: z.string().min(1, 'login.password_required'),
});

export type LoginFormData = z.infer<typeof loginSchema>;
