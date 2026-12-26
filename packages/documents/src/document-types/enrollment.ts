import { z } from 'zod';
import { defineDocumentType } from './define';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');

export const enrollmentPayload = z
  .object({
    school: z
      .object({
        name: z.string().min(1),
        code: z.string().min(1),
        city: z.string().min(1),
        country: z.string().optional(),
        currency: z.string().optional(),
        ministry: z.string().optional(),
        /** The colour the campus chose for itself, when it chose one. */
        color: z
          .string()
          .regex(/^#[0-9a-f]{6}$/)
          .optional(),
        /** Head of the school, printed under the signature. */
        headName: z.string().nullable(),
      })
      .strict(),
    student: z
      .object({
        fullName: z.string().min(1),
        birthDate: isoDate.nullable(),
        birthPlace: z.string().nullable(),
        /** 'M' or 'F', as printed on the bulletin. */
        gender: z.enum(['M', 'F']).nullable(),
        age: z.number().int().nonnegative().nullable(),
        matricule: z.string().nullable(),
      })
      .strict(),
    /**
     * The guardian the school linked to the student. Every field may be null:
     * the object itself is always there, so templates can print a blank line
     * instead of failing on a missing variable.
     */
    parent: z
      .object({
        fullName: z.string().nullable(),
        phone: z.string().nullable(),
        email: z.string().nullable(),
        address: z.string().nullable(),
      })
      .strict(),
    class: z.object({ name: z.string().min(1), level: z.string().min(1) }).strict(),
    enrollment: z
      .object({
        id: z.string().uuid(),
        date: isoDate,
        /** "2025-2026", the period the document is numbered for. */
        schoolYear: z.string().min(4),
      })
      .strict(),
  })
  .strict();

export type EnrollmentPayload = z.infer<typeof enrollmentPayload>;

export const enrollment = defineDocumentType({
  key: 'enrollment',
  subject: 'student',
  oneTemplatePerScope: true,
  params: z.object({ studentId: z.string().uuid(), enrollmentId: z.string().uuid() }).strict(),
  payload: enrollmentPayload,
  payloadVersion: 1,
  blocks: [
    'header',
    'title',
    'text',
    'richText',
    'infoGrid',
    'image',
    'spacer',
    'signatures',
    'panels',
    'qrVerify',
    'watermark',
  ],
  // A fiche d'inscription is handed over signed: the signer's block is its mark.
  requiredBlocks: ['signatures'],
  numbering: { prefix: 'INS', period: 'schoolYear' },
  schoolYearOf: (payload) => payload.enrollment.schoolYear,
  publicView: (payload) => ({
    schoolName: payload.school.name,
    holderName: payload.student.fullName,
  }),
  sample: {
    school: {
      name: 'Complexe Scolaire Saint-Joseph',
      code: 'SJG',
      city: 'Kinshasa',
      country: 'République démocratique du Congo',
      currency: 'FC',
      ministry: "Ministère de l'Éducation Nationale et Nouvelle Citoyenneté",
      headName: 'Jean Muamba',
    },
    student: {
      fullName: 'Marie Kabila',
      birthDate: '2012-04-03',
      birthPlace: 'Kinshasa',
      gender: 'F',
      age: 13,
      matricule: null,
    },
    parent: {
      fullName: 'Sophie Kabila',
      phone: '+243 81 234 5678',
      email: 'sophie.kabila@example.com',
      address: 'Gombe, Kinshasa',
    },
    class: { name: '6ème A', level: '6ème' },
    enrollment: {
      id: '00000000-0000-4000-8000-000000000001',
      date: '2025-09-01',
      schoolYear: '2025-2026',
    },
  },
});
