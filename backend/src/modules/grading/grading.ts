import { z } from 'zod';

/**
 * How a school turns grades into a result. Thresholds are kept in percent,
 * whatever unit the school reads them in.
 */
export const scaleSchema = z
  .object({
    /** The unit results are shown in. */
    display: z.enum(['percent', 'out_of_20']),
    passPercent: z.number().min(0).max(100),
    /** Whether the coefficient of a course weighs in the average. */
    weighted: z.boolean(),
    mentions: z
      .array(
        z
          .object({ from: z.number().min(0).max(100), label: z.string().trim().min(1).max(60) })
          .strict(),
      )
      .max(10),
  })
  .strict()
  .superRefine(({ mentions, passPercent }, ctx) => {
    mentions.forEach(({ from }, index) => {
      if (mentions.findIndex((m) => m.from === from) !== index) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['mentions', index, 'from'],
          message: 'Two mentions start at the same result',
        });
      }
      if (from < passPercent) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['mentions', index, 'from'],
          message: 'A mention cannot start under the pass mark',
        });
      }
    });
  });

export type GradingScale = z.infer<typeof scaleSchema>;

/**
 * What applies to a school that chose nothing: the calculation the application
 * always used, with a starting list of mentions no official text confirms.
 */
export const DEFAULT_SCALE: GradingScale = {
  display: 'percent',
  passPercent: 50,
  weighted: false,
  mentions: [
    { from: 90, label: 'Excellent' },
    { from: 80, label: 'La plus grande distinction' },
    { from: 70, label: 'Grande distinction' },
    { from: 60, label: 'Distinction' },
    { from: 50, label: 'Satisfaction' },
  ],
};

/** The French way: a weighted average out of 20, with the usual baccalauréat mentions. */
export const FRENCH_SCALE: GradingScale = {
  display: 'out_of_20',
  passPercent: 50,
  weighted: true,
  mentions: [
    { from: 80, label: 'Très bien' },
    { from: 70, label: 'Bien' },
    { from: 60, label: 'Assez bien' },
    { from: 50, label: 'Passable' },
  ],
};

export const PRESETS = [
  { key: 'percent', scale: DEFAULT_SCALE },
  { key: 'french', scale: FRENCH_SCALE },
] as const;

/** The grades of one course, added up. */
export interface CourseLine {
  score: number | null;
  max: number;
  coefficient: number;
}

/** Drops the noise of floating point, so an exact 14/20 never reads 69.999999. */
const exact = (n: number) => Math.round(n * 1e6) / 1e6;
const round = (n: number, decimals: number) => Math.round(n * 10 ** decimals) / 10 ** decimals;

/** The result of a set of courses, from 0 to 100. */
export function percentOf(lines: CourseLine[], weighted: boolean): number {
  const sum = (value: (line: CourseLine) => number) =>
    lines.reduce((total, line) => total + value(line), 0);
  const [obtained, possible] = weighted
    ? [
        sum((l) => (l.max > 0 ? (l.coefficient * (l.score ?? 0)) / l.max : 0)),
        sum((l) => (l.max > 0 ? l.coefficient : 0)),
      ]
    : [sum((l) => l.score ?? 0), sum((l) => l.max)];
  return possible > 0 ? exact((obtained / possible) * 100) : 0;
}

/**
 * The totals a report card prints: the points added up when that is the result,
 * otherwise the average in the unit of the school.
 */
export function totalsOf(lines: CourseLine[], scale: GradingScale) {
  const percent = percentOf(lines, scale.weighted);
  if (scale.display === 'percent' && !scale.weighted) {
    return {
      obtained: round(
        lines.reduce((total, line) => total + (line.score ?? 0), 0),
        1,
      ),
      max: lines.reduce((total, line) => total + line.max, 0),
      percent: round(percent, 1),
    };
  }
  const max = scale.display === 'out_of_20' ? 20 : 100;
  return { obtained: round((percent * max) / 100, 2), max, percent: round(percent, 1) };
}

/** null under the pass mark, or when no mention starts that low: failing is not a mention. */
export function mentionOf(percent: number, scale: GradingScale): string | null {
  const reached = scale.mentions
    .filter((mention) => exact(percent) >= mention.from)
    .sort((a, b) => b.from - a.from);
  return exact(percent) >= scale.passPercent ? (reached[0]?.label ?? null) : null;
}
