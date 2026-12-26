import { z } from 'zod';
import { defineDocumentType } from './define';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');

export const CONTRACT_KINDS = ['permanent', 'fixed_term', 'part_time'] as const;

export const teacherContractPayload = z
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
    teacher: z
      .object({
        id: z.string().uuid(),
        fullName: z.string().min(1),
        birthDate: isoDate.nullable(),
        /** 'M' or 'F'. */
        gender: z.enum(['M', 'F']).nullable(),
        qualification: z.string().nullable(),
        specialization: z.string().nullable(),
        yearsOfExperience: z.number().int().nonnegative().nullable(),
      })
      .strict(),
    /** The teacher's assignment to this campus: what the contract is about. */
    contract: z
      .object({
        id: z.string().uuid(),
        type: z.enum(CONTRACT_KINDS),
        /** The type as a phrase, so a template prints it without a condition. */
        typeLabel: z.string().min(1),
        hireDate: isoDate,
        endDate: isoDate.nullable(),
        /** Monthly. The currency is the school's, written in the template. */
        salary: z.number().nonnegative().nullable(),
        weeklyHours: z.number().int().nonnegative().nullable(),
        subjects: z.string().nullable(),
        clauses: z.string().nullable(),
        /** "2025-2026", the period the contract is numbered for. */
        schoolYear: z.string().min(4),
      })
      .strict(),
  })
  .strict();

export type TeacherContractPayload = z.infer<typeof teacherContractPayload>;

/**
 * A teacher's employment contract, filled from the teacher's record and their
 * assignment to the campus. It is about a teacher, not a student: the person
 * issuing names the teacher, and the school's template carries the wording.
 */
export const teacherContract = defineDocumentType({
  key: 'teacher_contract',
  subject: 'teacher',
  oneTemplatePerScope: true,
  params: z.object({ teacherId: z.string().uuid() }).strict(),
  payload: teacherContractPayload,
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
  // A contract binds both parties: the signature block is its mark.
  requiredBlocks: ['signatures'],
  numbering: { prefix: 'CTR', period: 'schoolYear' },
  schoolYearOf: (payload) => payload.contract.schoolYear,
  // The public page confirms the contract exists; it shows no salary, no clause.
  publicView: (payload) => ({
    schoolName: payload.school.name,
    holderName: payload.teacher.fullName,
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
    teacher: {
      id: '00000000-0000-4000-8000-000000000002',
      fullName: 'Patrick Lukusa',
      birthDate: '1988-06-21',
      gender: 'M',
      qualification: 'Licence en mathématiques',
      specialization: 'Mathématiques',
      yearsOfExperience: 6,
    },
    contract: {
      id: '00000000-0000-4000-8000-000000000003',
      type: 'permanent',
      typeLabel: 'à durée indéterminée',
      hireDate: '2025-09-01',
      endDate: null,
      salary: 450000,
      weeklyHours: 20,
      subjects: 'Mathématiques, Physique',
      clauses: 'Période d’essai de trois mois.',
      schoolYear: '2025-2026',
    },
  },
});
