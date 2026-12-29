import { z } from 'zod';
import { defineDocumentType } from './define';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');

export const bulletinPayload = z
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
        /** The name apart from the first name, for the cards that print them in two boxes. */
        lastName: z.string().optional(),
        firstName: z.string().optional(),
        birthDate: isoDate.nullable(),
        birthPlace: z.string().nullable().optional(),
        address: z.string().nullable().optional(),
        gender: z.enum(['M', 'F']).nullable(),
        matricule: z.string().nullable(),
        nationality: z.string().nullable().optional(),
        /** "Externe", "Interne" or "Demi-pensionnaire". */
        regime: z.string().nullable().optional(),
        /** "Oui" or "Non": placed in the school by the State. */
        assigned: z.string().nullable().optional(),
        /** "Oui" when the student repeats the year they are in, else "Non". */
        repeater: z.string().nullable().optional(),
      })
      .strict(),
    class: z
      .object({
        name: z.string().min(1),
        level: z.string().min(1),
        /** The série or filière of the class, when it has one. */
        series: z.string().nullable().optional(),
        /** Students of the class, the "effectif". */
        size: z.number().int().positive().optional(),
      })
      .strict(),
    period: z.object({ name: z.string().min(1), schoolYear: z.string().min(1) }).strict(),
    rows: z
      .array(
        z
          .object({
            course: z.string().min(1),
            /** null when the student has no grade for this course. */
            score: z.number().min(0).nullable(),
            max: z.number().positive(),
            coefficient: z.number().positive(),
            /** The teacher of the course in this class, "NOM Prénom". */
            teacher: z.string().nullable().optional(),
            /**
             * What the student did during the term in this course, out of 20: the average of their
             * class work (everything but the exam). The "moyenne de classe" of a Congolese card.
             */
            continuous: z.number().min(0).max(20).nullable().optional(),
            /** Their exam (composition) out of 20. */
            composition: z.number().min(0).max(20).nullable().optional(),
            /** The course average out of 20: the mean of the two, or the one that exists. */
            average: z.number().min(0).max(20).nullable().optional(),
            /** The average times the coefficient: the "M×Coef" and "Total" columns. */
            points: z.number().min(0).nullable().optional(),
            /** The average of the whole class in this course, out of 20. */
            classAverage: z.number().min(0).max(20).nullable().optional(),
            /** The place among the students of the class who have an average in the course. */
            rank: z
              .object({ position: z.number().int().positive(), of: z.number().int().positive() })
              .strict()
              .nullable()
              .optional(),
            /** The mention of the school's scale for the course average, null under the pass mark. */
            appreciation: z.string().nullable().optional(),
          })
          .strict()
          .refine((row) => row.score === null || row.score <= row.max, 'score above max'),
      )
      .min(1),
    totals: z
      .object({
        obtained: z.number().min(0),
        max: z.number().positive(),
        percent: z.number().min(0).max(100),
      })
      .strict(),
    rank: z
      .object({ position: z.number().int().positive(), of: z.number().int().positive() })
      .strict()
      .nullable(),
    /** The term as the Congolese card prints it: points, coefficients and the average out of 20. */
    summary: z
      .object({
        points: z.number().min(0),
        coefficient: z.number().min(0),
        average: z.number().min(0).max(20).nullable(),
      })
      .strict()
      .optional(),
    /** How the class did, out of 20: the average of the students, the weakest and the best. */
    classStats: z
      .object({
        size: z.number().int().positive(),
        average: z.number().min(0).max(20),
        min: z.number().min(0).max(20),
        max: z.number().min(0).max(20),
      })
      .strict()
      .nullable()
      .optional(),
    /** The days the student was away or late during the term, from the attendance registers. */
    attendance: z
      .object({
        absences: z.number().int().min(0),
        lates: z.number().int().min(0),
      })
      .strict()
      .optional(),
    /** The conduct and honour the class council recorded for the term. */
    council: z
      .object({
        distinction: z.string().nullable(),
        warnings: z.number().int().min(0),
        reprimands: z.number().int().min(0),
        exclusionDays: z.number().int().min(0),
      })
      .strict()
      .optional(),
    mention: z.string().nullable(),
    decision: z.string().nullable(),
    /** What the class council wrote about the student, when it did. */
    councilRemark: z.string().nullable().optional(),
  })
  .strict();

export type BulletinPayload = z.infer<typeof bulletinPayload>;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** A sample line with the detail a Congolese card prints, drawn from the score. */
const sampleRow = (
  course: string,
  score: number | null,
  max: number,
  coefficient: number,
  teacher: string,
  position: number,
) => {
  const average = score === null ? null : round2((score / max) * 20);
  return {
    course,
    score,
    max,
    coefficient,
    teacher,
    continuous: average === null ? null : round2(Math.max(0, average - 0.5)),
    composition: average === null ? null : round2(Math.min(20, average + 0.5)),
    average,
    points: average === null ? null : round2(average * coefficient),
    classAverage: average === null ? null : round2(Math.max(0, average - 2.5)),
    rank: average === null ? null : { position, of: 38 },
    appreciation:
      average === null ? null : average >= 16 ? 'Très bien' : average >= 14 ? 'Bien' : 'Passable',
  };
};

const sampleRows = [
  sampleRow('Mathématiques', 34, 40, 4, 'MIABOUNA Sylvestre', 4),
  sampleRow('Français', 31, 40, 4, 'NGOMA Pello', 6),
  sampleRow('Physique-Chimie', 26, 40, 3, 'BOBANTISSA Antigone', 9),
  sampleRow('Biologie', 28, 40, 3, 'MPASSI Joseph', 5),
  sampleRow('Histoire-Géographie', 15, 20, 2, 'NGOMA Pello', 7),
  sampleRow('Anglais', 16, 20, 2, 'MOUHINGOU Pascien', 3),
  sampleRow('Éducation Civique', 17, 20, 1, 'MANDOUDI André', 2),
  sampleRow('Informatique', 18, 20, 1, 'MANDOUDI André', 1),
  sampleRow('Religion', 9, 10, 1, 'MPASSI Joseph', 4),
  sampleRow('Éducation Physique', 8, 10, 1, 'MANDOUDI André', 8),
  sampleRow('Dessin', null, 10, 1, 'MPASSI Joseph', 0),
  sampleRow('Lingala', 14, 20, 1, 'NGOMA Pello', 12),
];

export const bulletin = defineDocumentType({
  key: 'bulletin',
  subject: 'student',
  oneTemplatePerScope: true,
  params: z
    .object({
      studentId: z.string().uuid(),
      classId: z.string().uuid(),
      academicPeriodId: z.string().uuid(),
    })
    .strict(),
  payload: bulletinPayload,
  payloadVersion: 1,
  blocks: [
    'header',
    'title',
    'text',
    'richText',
    'infoGrid',
    'image',
    'spacer',
    'gradesTable',
    'signatures',
    'panels',
    'table',
    'qrVerify',
    'watermark',
  ],
  requiredBlocks: ['gradesTable'],
  numbering: { prefix: 'BUL', period: 'schoolYear' },
  schoolYearOf: (payload) => payload.period.schoolYear,
  periodOf: (payload) => `${payload.period.schoolYear} ${payload.period.name}`,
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
      headName: 'Jean-Pierre Lukusa',
    },
    student: {
      fullName: 'Marie Kabila Mbuyi',
      lastName: 'KABILA MBUYI',
      firstName: 'Marie',
      birthDate: '2011-03-12',
      birthPlace: 'Kinshasa',
      address: '12, avenue de la Libération, Gombe',
      gender: 'F',
      matricule: 'SJG-2019-0457',
      nationality: 'Congolaise',
      regime: 'Externe',
      assigned: 'Non',
      repeater: 'Non',
    },
    class: {
      name: '1ère Année Secondaire A',
      level: 'Secondaire',
      series: 'Littéraire',
      size: 38,
    },
    period: { name: '1er Trimestre', schoolYear: '2025-2026' },
    rows: sampleRows,
    totals: { obtained: 216, max: 290, percent: 74.5 },
    summary: { points: 234.5, coefficient: 24, average: 14.9 },
    classStats: { size: 38, average: 11.2, min: 6.2, max: 16.2 },
    attendance: { absences: 2, lates: 1 },
    council: { distinction: 'Tableau d’honneur', warnings: 0, reprimands: 0, exclusionDays: 0 },
    rank: { position: 4, of: 38 },
    mention: 'Distinction',
    decision: 'Admise',
    councilRemark: 'Félicitations du conseil de classe.',
  },
});
