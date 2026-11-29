import type { GradingScale } from '@entities/grading/model/types';

/**
 * The reading of a scale, as the server does it for the report card
 * (backend `modules/grading/grading.ts`): the two must stay alike.
 */
export interface CourseLine {
  score: number;
  max: number;
  coefficient: number;
}

/** Drops the noise of floating point, so an exact 14/20 never reads 69.999999. */
const exact = (n: number) => Math.round(n * 1e6) / 1e6;

/** The grades of each course added up, with the highest of their coefficients. */
export function courseLines(
  grades: ReadonlyArray<{
    courseId: string;
    score: string;
    maxScore: string;
    coefficient: string;
  }>,
): CourseLine[] {
  const lines = new Map<string, CourseLine>();
  for (const grade of grades) {
    const line = lines.get(grade.courseId) ?? { score: 0, max: 0, coefficient: 0 };
    line.score += Number(grade.score);
    line.max += Number(grade.maxScore);
    line.coefficient = Math.max(line.coefficient, Number(grade.coefficient));
    lines.set(grade.courseId, line);
  }
  return [...lines.values()];
}

/** The result of a set of courses, from 0 to 100. */
export function percentOf(lines: CourseLine[], weighted: boolean): number {
  let obtained = 0;
  let possible = 0;
  for (const line of lines) {
    if (line.max <= 0) continue;
    obtained += weighted ? (line.coefficient * line.score) / line.max : line.score;
    possible += weighted ? line.coefficient : line.max;
  }
  return possible > 0 ? exact((obtained / possible) * 100) : 0;
}

export const passes = (percent: number, scale: GradingScale) => exact(percent) >= scale.passPercent;

/** null under the pass mark, or when no mention starts that low. */
export function mentionOf(percent: number, scale: GradingScale): string | null {
  if (!passes(percent, scale)) return null;
  const reached = scale.mentions
    .filter((mention) => exact(percent) >= mention.from)
    .sort((a, b) => b.from - a.from);
  return reached[0]?.label ?? null;
}

/** A percentage as a number in the unit of the school. */
export const inUnit = (percent: number, scale: GradingScale) =>
  scale.display === 'out_of_20' ? percent / 5 : percent;

/** A percentage as the school reads it: "14.55/20" or "72.75%". */
export const formatResult = (percent: number, scale: GradingScale) =>
  `${inUnit(percent, scale).toFixed(2)}${scale.display === 'out_of_20' ? '/20' : '%'}`;

/** Green to yellow above the pass mark, red under it. */
export function resultColor(percent: number, scale: GradingScale): string {
  if (!passes(percent, scale)) return 'text-red-600 bg-red-50';
  if (percent >= 80) return 'text-green-600 bg-green-50';
  if (percent >= 70) return 'text-blue-600 bg-blue-50';
  if (percent >= 60) return 'text-cyan-600 bg-cyan-50';
  return 'text-yellow-600 bg-yellow-50';
}
