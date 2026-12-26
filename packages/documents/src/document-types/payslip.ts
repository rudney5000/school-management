import { z } from 'zod';
import { defineDocumentType } from './define';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');

export const payslipPayload = z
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
    /** The person paid: a teacher or a member of staff. */
    employee: z
      .object({
        id: z.string().uuid(),
        fullName: z.string().min(1),
        /** What the person is at the school, so a template prints it without a condition. */
        position: z.string().min(1),
      })
      .strict(),
    /** The pay of one month, as it was paid. Amounts are in the currency of the school. */
    pay: z
      .object({
        id: z.string().uuid(),
        /** `2026-12`. */
        month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
        /** The month as a phrase: "décembre 2026". */
        monthLabel: z.string().min(1),
        baseAmount: z.number().nonnegative(),
        bonus: z.number().nonnegative(),
        deduction: z.number().nonnegative(),
        /** Base plus bonus less deduction: what was paid. */
        net: z.number().nonnegative(),
        note: z.string().nullable(),
        paidOn: isoDate,
        /** How it was paid, as a phrase: "Espèces", "Virement bancaire"… */
        methodLabel: z.string().min(1),
        /** "2026-2027", the period the payslip is numbered for. */
        schoolYear: z.string().min(4),
      })
      .strict(),
  })
  .strict();

export type PayslipPayload = z.infer<typeof payslipPayload>;

/**
 * The payslip of one person for one month, issued once the pay has been paid:
 * the PDF is frozen at issue, and a paid line is no longer changed. The person
 * issuing names the line of the payroll, and the school's template carries the
 * wording.
 */
export const payslip = defineDocumentType({
  key: 'payslip',
  subject: 'payroll',
  oneTemplatePerScope: true,
  params: z.object({ payrollId: z.string().uuid() }).strict(),
  payload: payslipPayload,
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
  requiredBlocks: ['signatures'],
  numbering: { prefix: 'PAY', period: 'schoolYear' },
  schoolYearOf: (payload) => payload.pay.schoolYear,
  // The public page confirms the payslip exists; it shows no amount.
  publicView: (payload) => ({
    schoolName: payload.school.name,
    holderName: payload.employee.fullName,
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
    employee: {
      id: '00000000-0000-4000-8000-000000000002',
      fullName: 'Patrick Lukusa',
      position: 'Enseignant(e)',
    },
    pay: {
      id: '00000000-0000-4000-8000-000000000004',
      month: '2026-12',
      monthLabel: 'décembre 2026',
      baseAmount: 450000,
      bonus: 20000,
      deduction: 5000,
      net: 465000,
      note: 'Heures supplémentaires de décembre.',
      paidOn: '2026-12-24',
      methodLabel: 'Espèces',
      schoolYear: '2026-2027',
    },
  },
});
