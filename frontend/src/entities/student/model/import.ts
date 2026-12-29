/** What the server finds in a school's list of students (POST /students/import). */

export type ImportField =
  | 'lastName'
  | 'postName'
  | 'firstName'
  | 'gender'
  | 'dateOfBirth'
  | 'birthPlace'
  | 'matricule'
  | 'nationality'
  | 'regime'
  | 'stateAssigned'
  | 'email'
  | 'phone'
  | 'address'
  | 'className'
  | 'enrollmentDate';

export interface ImportColumn {
  index: number;
  header: string;
  /** What the column holds, or null when the import does not read it. */
  field: ImportField | null;
}

/** What is wrong with a row, as a code the screen writes in the person's language. */
export type ImportProblem =
  | { code: 'required'; field: ImportField }
  | { code: 'tooLong'; field: ImportField }
  | { code: 'invalidGender'; value: string }
  | { code: 'invalidDate'; field: ImportField; value: string }
  | { code: 'implausibleDate'; value: string }
  | { code: 'invalidEmail'; value: string }
  | { code: 'emailTaken'; value: string }
  | { code: 'matriculeTaken'; value: string }
  | { code: 'invalidRegime'; value: string }
  | { code: 'invalidYesNo'; value: string }
  | { code: 'invalidPhone'; value: string }
  | { code: 'unknownClass'; value: string };

export interface ImportRow {
  /** The line in the file: the first line is the headers. */
  line: number;
  status: 'ok' | 'duplicate' | 'error';
  student: {
    lastName: string;
    firstName: string;
    gender?: 'male' | 'female';
    dateOfBirth?: string;
    className?: string;
  };
  problems: ImportProblem[];
  /** For a duplicate: already in the school, or earlier in the same file. */
  duplicateOf?: 'school' | 'file';
}

export interface ImportReport {
  columns: ImportColumn[];
  /** Needed columns the file does not have. */
  missing: ImportField[];
  rows: ImportRow[];
  summary: { ok: number; duplicate: number; error: number };
  /** How many students were created: none for a first look. */
  imported: number;
}

/** The list as the screen reads it from the file: a table, or the text of a CSV file. */
export type ImportSource =
  | { table: { headers: string[]; rows: Array<Array<string | null>> } }
  | { csv: string };

export type ImportStudentsDto = ImportSource & {
  subSchoolId: string;
  classId?: string;
  dryRun: boolean;
};
