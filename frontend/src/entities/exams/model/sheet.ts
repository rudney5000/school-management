/** The class list of an exam, in the order of its printed sheet (ADR-010 D5). */
export interface ExamRoster {
  examId: string;
  title: string;
  maxScore: string;
  /** Changes with the class list: it says whether a sheet is still the current one. */
  code: string;
  students: { id: string; number: number; name: string }[];
}

/** What was written for one student on a filled sheet. */
export interface SheetEntry {
  studentId: string;
  number: number;
  name: string;
  status: 'score' | 'absent' | 'blank';
  score: number | null;
}

export interface SheetReading {
  code: string;
  entries: SheetEntry[];
  /** `line` 0 is about the list as a whole. */
  errors: { line: number; message: string }[];
}
