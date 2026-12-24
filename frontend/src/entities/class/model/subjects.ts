/** A subject of the school, and whether a class has it, with what weight in its average. */
export interface ClassSubject {
  courseId: string;
  name: string;
  code: string;
  /** Whether the class has this subject. */
  linked: boolean;
  /** The weight in the average of the class; null until the school sets it. */
  coefficient: number | null;
  /** The teacher this class named for the subject, if any. */
  teacherId: string | null;
  teacherName: string | null;
  /** The teacher of the subject itself: the one who teaches it in the classes naming none. */
  courseTeacherId: string | null;
  courseTeacherName: string | null;
}

/** What copying the subjects of another class did. */
export interface CopySubjectsResult {
  /** Subjects the class did not have. */
  added: number;
  /** Coefficients filled in on subjects the class had without one. */
  filled: number;
  /** Subjects the class already held, left as they were. */
  kept: number;
  /** Subjects a closed period already counted, left as they were. */
  locked: number;
}

export interface ClassSubjects {
  class: { id: string; name: string };
  courses: ClassSubject[];
}
