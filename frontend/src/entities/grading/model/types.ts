/** How a school turns grades into a result. Thresholds are in percent. */
export interface GradingScale {
  display: 'percent' | 'out_of_20';
  passPercent: number;
  weighted: boolean;
  mentions: Array<{ from: number; label: string }>;
}

export type GradingScope = 'group' | 'sub_school';

/** What GET /grading returns for a sub-school. */
export interface GradingOverview {
  source: GradingScope | 'default';
  effective: GradingScale;
  /** null when the sub-school, or the group, has no scale of its own. */
  subSchool: GradingScale | null;
  group: GradingScale | null;
  canEdit: { subSchool: boolean; group: boolean };
  presets: Array<{ key: 'percent' | 'french'; scale: GradingScale }>;
  history: Array<{ createdAt: string; scope: GradingScope; by: string | null; reset: boolean }>;
}
