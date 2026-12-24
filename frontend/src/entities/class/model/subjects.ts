/** A subject of the school, and whether a class has it, with what weight in its average. */
export interface ClassSubject {
  courseId: string;
  name: string;
  code: string;
  /** Whether the class has this subject. */
  linked: boolean;
  /** The weight in the average of the class; null until the school sets it. */
  coefficient: number | null;
}

export interface ClassSubjects {
  class: { id: string; name: string };
  courses: ClassSubject[];
}
