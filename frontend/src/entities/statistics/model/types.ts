import type { CurrencyRef } from '@entities/currency/model/types';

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

export type ContractType = 'permanent' | 'fixed_term' | 'part_time';

export interface TeacherRow {
  teacherId: string;
  name: string;
  gender: 'male' | 'female';
  contractType: ContractType | null;
  weeklyHours: number | null;
  /** Classes the teacher is in the timetable of, or teaches a course of. */
  classes: number;
  attendance: AttendanceCounts;
}

export interface ContractCount extends GenderCount {
  contractType: ContractType | null;
}

/** The active teachers of a sub-school, with their attendance over a school year. */
export interface TeacherStatistics {
  schoolYear: string;
  from: string;
  to: string;
  totals: GenderCount & {
    weeklyHours: number;
    /** Years, one decimal; null without teachers. */
    averageExperience: number | null;
  };
  byContract: ContractCount[];
  attendance: AttendanceCounts;
  teachers: TeacherRow[];
}

export interface FeeCollection {
  /** Students enrolled that year in a class with fee lines. */
  students: number;
  paid: number;
  partial: number;
  unpaid: number;
  due: number;
  received: number;
  balance: number;
  /** received / due in percent; null when nothing is due. */
  collectionRate: number | null;
}

export interface ClassFees extends FeeCollection {
  classId: string;
  name: string;
  gradeLevel: string | null;
}

/** What the classes owe in school fees over a school year, and what was received. */
export interface FeeStatistics {
  schoolYear: string;
  /** The currency the collection is read in, as it is written. */
  currency: string;
  currencyId: string | null;
  /** The currencies the campus bills in: a collection is read for each. */
  currencies: CurrencyRef[];
  totals: FeeCollection;
  byClass: ClassFees[];
}
