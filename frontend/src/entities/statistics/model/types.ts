export interface GenderCount {
  male: number;
  female: number;
  total: number;
}

export interface ClassEnrollment extends GenderCount {
  classId: string;
  name: string;
}

export interface LevelEnrollment extends GenderCount {
  gradeLevel: string | null;
  classes: number;
}

/** The headcount of a sub-school for one school year (`2026-2027`). */
export interface EnrollmentStatistics {
  schoolYear: string;
  totals: GenderCount;
  byLevel: LevelEnrollment[];
  byClass: ClassEnrollment[];
}
