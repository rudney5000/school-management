import { z } from 'zod';
import { COUNTRY_CODES } from './countries';

export const LEVELS = ['preschool', 'primary', 'secondary'] as const;

const text = (max: number) => z.string().trim().min(1).max(max);
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || undefined)
    .optional();
/** Starts with + or a digit, which is how sign-in tells a phone from a username. */
const phone = z
  .string()
  .trim()
  .max(20)
  .regex(/^\+?\d[\d\s().-]*$/, 'Invalid phone number')
  .refine((value) => value.replace(/\D/g, '').length >= 6, 'Invalid phone number');
const email = z.string().trim().toLowerCase().email().max(255);

export const signupSchema = z
  .object({
    establishmentType: z.enum(['school', 'higher']),
    schoolName: text(255),
    countryCode: z.enum(COUNTRY_CODES),
    city: text(100),
    commune: optional(100),
    district: text(100),
    address: optional(500),
    phone,
    email: email.optional().or(z.literal('').transform(() => undefined)),
    studentCount: z.number().int().min(1).max(100_000).optional(),
    levels: z.array(z.enum(LEVELS)).max(LEVELS.length).default([]),
    gradingChoice: z.enum(['percent', 'french', 'other']).optional(),
    gradingOther: optional(255),
    requesterFirstName: text(100),
    requesterLastName: text(100),
    requesterRole: z.enum(['director', 'promoter', 'other']),
    requesterPhone: phone,
    requesterEmail: email,
    consent: z.literal(true),
    locale: z.enum(['fr', 'en', 'ru', 'ln']),
    /** A trap: hidden from people, filled in by the programs that fill every field. */
    website: z.string().max(500).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.establishmentType !== 'school') return;
    if (value.levels.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['levels'], message: 'Choose at least one level' });
    }
    if (!value.gradingChoice) {
      ctx.addIssue({ code: 'custom', path: ['gradingChoice'], message: 'Choose how you grade' });
    }
    if (value.gradingChoice === 'other' && !value.gradingOther) {
      ctx.addIssue({ code: 'custom', path: ['gradingOther'], message: 'Say how you grade' });
    }
  });

export const placesQuerySchema = z.object({ country: z.enum(COUNTRY_CODES) });

export const listQuerySchema = z.object({
  status: z.enum(['pending', 'accepted', 'rejected']).optional(),
});

export const paramsSchema = z.object({ id: z.string().uuid() });

export const acceptSchema = z
  .object({
    /** Where the school goes; what is left out is taken from the request. */
    department: z.string().trim().min(1).max(100).optional(),
    city: z.string().trim().min(1).max(100).optional(),
    commune: z.string().trim().min(1).max(100).optional(),
    district: z.string().trim().min(1).max(100).optional(),
    /** Needed when the request named a country not in the list. */
    countryName: z.string().trim().min(1).max(100).optional(),
    countryCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{3}$/)
      .transform((value) => value.toUpperCase())
      .optional(),
    /** Needed when the school said `other`. */
    grading: z.enum(['percent', 'french']).optional(),
  })
  .strict();

export const rejectSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export type SignupInput = z.infer<typeof signupSchema>;
export type AcceptInput = z.infer<typeof acceptSchema>;
