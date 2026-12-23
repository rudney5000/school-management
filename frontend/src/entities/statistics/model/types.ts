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

export interface AttendanceCounts {
  present: number;
  absent: number;
  late: number;
  excused: number;
  total: number;
  /** (present + late) / total in percent; null when nothing was recorded. */
  presenceRate: number | null;
}

export interface ClassAttendance extends AttendanceCounts {
  classId: string;
  name: string;
  gradeLevel: string | null;
}

export interface MonthAttendance extends AttendanceCounts {
  /** `2025-09` */
  month: string;
}

/** The attendance of the students of a sub-school over a school year. */
export interface AttendanceStatistics {
  schoolYear: string;
  from: string;
  to: string;
  totals: AttendanceCounts;
  byClass: ClassAttendance[];
  byMonth: MonthAttendance[];
}

export interface ResultCounts {
  /** Students enrolled in the class that year. */
  students: number;
  /** Those graded in every course of every period of the year: the others have no result yet. */
  graded: number;
  passed: number;
  failed: number;
  /** Mean of the percentages of the year of the graded students; null when none is graded. */
  averagePercent: number | null;
  /** passed / graded in percent; null when none is graded. */
  passRate: number | null;
}

export interface ClassResults extends ResultCounts {
  classId: string;
  name: string;
}

export interface LevelResults extends ResultCounts {
  gradeLevel: string | null;
  classes: number;
}

/** How each class did over a school year. */
export interface ResultStatistics {
  schoolYear: string;
  /** How the school reads results: the unit they are shown in, and the pass mark in percent. */
  scale: { display: 'percent' | 'out_of_20'; passPercent: number };
  totals: ResultCounts;
  byLevel: LevelResults[];
  byClass: ClassResults[];
}
