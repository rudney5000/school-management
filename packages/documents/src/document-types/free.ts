import { z } from 'zod';
import { defineDocumentType } from './define';

export const freePayload = z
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
      })
      .strict(),
    /** The values typed when issuing, by field key. Checked against the template's fields. */
    fields: z.record(z.string()),
  })
  .strict();

export type FreePayload = z.infer<typeof freePayload>;

/**
 * A document the school writes itself in the editor: certificate,
 * attestation, contract… Its text and its fields come from the template;
 * the backend only adds the school.
 */
export const freeDocument = defineDocumentType({
  key: 'free',
  subject: null,
  oneTemplatePerScope: false,
  manualFields: true,
  // A certificate is about a student, a teacher's contract is not.
  optionalSubject: 'student',
  params: z.object({ studentId: z.string().uuid().optional() }).strict(),
  payload: freePayload,
  payloadVersion: 1,
  blocks: [
    'header',
    'title',
    'text',
    'richText',
    'image',
    'spacer',
    'signatures',
    'panels',
    'qrVerify',
    'watermark',
  ],
  requiredBlocks: ['richText'],
  numbering: { prefix: 'DOC', period: 'calendarYear' },
  publicView: (payload) => ({ schoolName: payload.school.name, holderName: null }),
  sample: {
    school: {
      name: 'Complexe Scolaire Saint-Joseph',
      code: 'SJG',
      city: 'Kinshasa',
      country: 'République démocratique du Congo',
      currency: 'FC',
      ministry: "Ministère de l'Éducation Nationale et Nouvelle Citoyenneté",
    },
    fields: {},
  },
});
