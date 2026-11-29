/**
 * The mention of a result, by its lowest percentage. A starting scale to be
 * confirmed by the schools: no official text was found for it.
 */
const SCALE: ReadonlyArray<readonly [number, string]> = [
  [90, 'Excellent'],
  [80, 'La plus grande distinction'],
  [70, 'Grande distinction'],
  [60, 'Distinction'],
  [50, 'Satisfaction'],
];

/** null under the pass mark: failing is a decision, not a mention. */
export const mentionOf = (percent: number): string | null =>
  SCALE.find(([from]) => percent >= from)?.[1] ?? null;
