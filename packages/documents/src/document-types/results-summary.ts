import { z } from 'zod';
import { defineDocumentType } from './define';

const count = z.number().int().min(0);

/** A number of students and, among them, the girls (the "DF" column of the statements). */
const headcount = z.object({ total: count, girls: count }).strict();

/** The admitted bands, by the whole mark out of 20 they start at: `b18` is 18 and above. */
const admittedBands = z
  .object({
    b18: count,
    b17: count,
    b16: count,
    b15: count,
    b14: count,
    b13: count,
    b12: count,
    b11: count,
    b10: count,
  })
  .strict();

/** The failed bands: `b9` is 9 up to 10, `b0` is under 1. */
const failedBands = z
  .object({
    b9: count,
    b8: count,
    b7: count,
    b6: count,
    b5: count,
    b4: count,
    b3: count,
    b2: count,
    b1: count,
    b0: count,
  })
  .strict();

/** The students who failed by a hair, counted from 9,80 down to 9,00 (cumulative). */
const retakeBands = z
  .object({ b980: count, b960: count, b940: count, b920: count, b900: count })
  .strict();

const percent = z.number().min(0).max(100);

/** The results of one class, or of all the classes together. */
const summaryRow = z
  .object({
    class: z.string().min(1),
    enrolled: headcount,
    /** Those who have a term average: the students the class graded. */
    present: headcount,
    /** Enrolled and without a mark this term. */
    absent: headcount,
    admitted: z
      .object({
        ...admittedBands.shape,
        total: count,
        girls: count,
        /** Of those present, out of 100. */
        percent,
      })
      .strict(),
    failed: z
      .object({
        ...failedBands.shape,
        total: count,
        girls: count,
        percent,
      })
      .strict(),
  })
  .strict();

const retakeRow = z
  .object({
    class: z.string().min(1),
    ...retakeBands.shape,
    total: count,
    girls: count,
    percent,
  })
  .strict();

export const resultsSummaryPayload = z
  .object({
    school: z
      .object({
        name: z.string().min(1),
        code: z.string().min(1),
        city: z.string().min(1),
        country: z.string().optional(),
        currency: z.string().optional(),
        ministry: z.string().optional(),
        color: z
          .string()
          .regex(/^#[0-9a-f]{6}$/)
          .optional(),
        headName: z.string().nullable(),
      })
      .strict(),
    period: z.object({ name: z.string().min(1), schoolYear: z.string().min(1) }).strict(),
    /** What the statement covers, as it is printed under the title. */
    scope: z
      .object({
        /** The names of the classes, joined: "3ème/A, 4ème/A". */
        classes: z.string().min(1),
        sexes: z.string().min(1),
        subjects: z.string().min(1),
      })
      .strict(),
    /** One row per class, then the sum of them. */
    rows: z.array(summaryRow).min(1),
    totals: summaryRow,
    retake: z
      .object({
        rows: z.array(retakeRow),
        totals: retakeRow,
      })
      .strict(),
  })
  .strict();

export type ResultsSummaryPayload = z.infer<typeof resultsSummaryPayload>;

const sampleRow = (
  name: string,
  enrolled: [number, number],
  present: [number, number],
  admitted: Partial<Record<string, number>>,
  failed: Partial<Record<string, number>>,
) => {
  const bands = <K extends string>(keys: K[], values: Partial<Record<string, number>>) =>
    Object.fromEntries(keys.map((k) => [k, values[k] ?? 0])) as Record<K, number>;
  const sum = (values: Partial<Record<string, number>>) =>
    Object.values(values).reduce<number>((a, b) => a + (b ?? 0), 0);
  const admittedTotal = sum(admitted);
  const failedTotal = sum(failed);
  const pct = (n: number) => (present[0] > 0 ? Math.round((n / present[0]) * 10000) / 100 : 0);
  return {
    class: name,
    enrolled: { total: enrolled[0], girls: enrolled[1] },
    present: { total: present[0], girls: present[1] },
    absent: { total: enrolled[0] - present[0], girls: enrolled[1] - present[1] },
    admitted: {
      ...bands(['b18', 'b17', 'b16', 'b15', 'b14', 'b13', 'b12', 'b11', 'b10'], admitted),
      total: admittedTotal,
      girls: Math.round(admittedTotal / 2),
      percent: pct(admittedTotal),
    },
    failed: {
      ...bands(['b9', 'b8', 'b7', 'b6', 'b5', 'b4', 'b3', 'b2', 'b1', 'b0'], failed),
      total: failedTotal,
      girls: Math.round(failedTotal / 2),
      percent: pct(failedTotal),
    },
  };
};

const sampleRows = [
  sampleRow(
    '3ème/A',
    [34, 15],
    [32, 14],
    { b14: 4, b13: 6, b12: 5, b11: 4, b10: 3 },
    { b9: 3, b8: 3, b7: 2, b6: 2 },
  ),
  sampleRow(
    '4ème/A',
    [25, 16],
    [25, 16],
    { b15: 2, b13: 5, b12: 4, b11: 3, b10: 2 },
    { b9: 4, b8: 3, b7: 2 },
  ),
  sampleRow(
    '5ème/A',
    [25, 12],
    [24, 12],
    { b14: 3, b12: 6, b11: 4, b10: 3 },
    { b9: 3, b8: 3, b6: 2 },
  ),
];

const sumRows = (rows: ReturnType<typeof sampleRow>[]) => {
  const add = (pick: (r: ReturnType<typeof sampleRow>) => number) =>
    rows.reduce((total, row) => total + pick(row), 0);
  const base = sampleRow('TOTAL', [0, 0], [0, 0], {}, {});
  const merged = { ...base } as ReturnType<typeof sampleRow>;
  merged.enrolled = { total: add((r) => r.enrolled.total), girls: add((r) => r.enrolled.girls) };
  merged.present = { total: add((r) => r.present.total), girls: add((r) => r.present.girls) };
  merged.absent = { total: add((r) => r.absent.total), girls: add((r) => r.absent.girls) };
  for (const key of Object.keys(base.admitted) as Array<keyof typeof base.admitted>) {
    if (key !== 'percent') merged.admitted[key] = add((r) => r.admitted[key]);
  }
  for (const key of Object.keys(base.failed) as Array<keyof typeof base.failed>) {
    if (key !== 'percent') merged.failed[key] = add((r) => r.failed[key]);
  }
  const present = merged.present.total;
  merged.admitted.percent = present
    ? Math.round((merged.admitted.total / present) * 10000) / 100
    : 0;
  merged.failed.percent = present ? Math.round((merged.failed.total / present) * 10000) / 100 : 0;
  return merged;
};

const sampleRetake = (
  name: string,
  bands: [number, number, number, number, number],
  girls: number,
) => {
  const total = bands[4];
  return {
    class: name,
    b980: bands[0],
    b960: bands[1],
    b940: bands[2],
    b920: bands[3],
    b900: bands[4],
    total,
    girls,
    percent: 3.1,
  };
};

/**
 * The results of the term of one or several classes, as the inspection asks for them: how many were
 * enrolled, present and absent; how many were admitted and failed, by band of the average out of 20;
 * and who failed by a hair. A statement of the school, not of a student.
 */
export const resultsSummary = defineDocumentType({
  key: 'results_summary',
  subject: null,
  oneTemplatePerScope: true,
  params: z
    .object({
      academicPeriodId: z.string().uuid(),
      /** The classes to cover; every class of the campus with students when left out. */
      classIds: z.array(z.string().uuid()).min(1).max(60).optional(),
      /** Counts only the girls ('F') or only the boys ('M'); both when left out. */
      sex: z.enum(['F', 'M']).optional(),
      /** Judges the students on their average in this course instead of the term's; all when left out. */
      courseId: z.string().uuid().optional(),
    })
    .strict(),
  payload: resultsSummaryPayload,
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
    'table',
    'qrVerify',
    'watermark',
  ],
  requiredBlocks: ['table'],
  numbering: { prefix: 'RES', period: 'schoolYear' },
  schoolYearOf: (payload) => payload.period.schoolYear,
  periodOf: (payload) => `${payload.period.schoolYear} ${payload.period.name}`,
  // The public page confirms the statement exists; it shows no result.
  publicView: (payload) => ({ schoolName: payload.school.name, holderName: null }),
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
    period: { name: '1er Trimestre', schoolYear: '2026-2027' },
    scope: {
      classes: '3ème/A, 4ème/A, 5ème/A',
      sexes: 'Masculin + Féminin',
      subjects: 'Toutes les matières',
    },
    rows: sampleRows,
    totals: sumRows(sampleRows),
    retake: {
      rows: [
        sampleRetake('3ème/A', [0, 1, 1, 2, 3], 1),
        sampleRetake('4ème/A', [0, 0, 1, 2, 4], 2),
      ],
      totals: sampleRetake('TOTAL', [0, 1, 2, 4, 7], 3),
    },
  },
});
