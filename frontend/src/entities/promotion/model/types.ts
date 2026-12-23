export interface RosterStudent {
  studentId: string;
  firstName: string;
  lastName: string;
  gender: 'male' | 'female';
  /** What was already decided for the student at the end of this year, if anything. */
  outcome: 'promoted' | 'repeated' | 'graduated' | 'left' | null;
  /** Where the student is already placed for the next year, if anywhere. */
  next: { enrollmentId: string; classId: string; className: string } | null;
}

/** The students of a class for the year that ends. */
export interface Roster {
  class: { id: string; name: string };
  /** The class of the next level in the school system of the country, when it can be told. */
  suggestedClass: { id: string; name: string } | null;
  /** Nothing follows the level of this class in the school system: its students graduate. */
  lastLevel: boolean;
  schoolYear: string;
  nextSchoolYear: string;
  students: RosterStudent[];
}

export interface PromoteDto {
  year: string;
  fromClassId: string;
  moves: { studentId: string; toClassId: string }[];
  departures: { studentId: string; outcome: 'graduated' | 'left' }[];
}

export interface PromotionResult {
  schoolYear: string;
  created: number;
  departed: number;
  skipped: string[];
}
