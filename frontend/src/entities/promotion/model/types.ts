export interface RosterStudent {
  studentId: string;
  firstName: string;
  lastName: string;
  gender: 'male' | 'female';
  /** Where the student is already placed for the next year, if anywhere. */
  next: { enrollmentId: string; classId: string; className: string } | null;
}

/** The students of a class for the year that ends. */
export interface Roster {
  class: { id: string; name: string };
  /** The class of the next level in the school system of the country, when it can be told. */
  suggestedClass: { id: string; name: string } | null;
  schoolYear: string;
  nextSchoolYear: string;
  students: RosterStudent[];
}

export interface PromoteDto {
  year: string;
  fromClassId: string;
  moves: { studentId: string; toClassId: string }[];
}

export interface PromotionResult {
  schoolYear: string;
  created: number;
  skipped: string[];
}
