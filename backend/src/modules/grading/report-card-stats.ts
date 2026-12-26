/**
 * What a Congolese report card prints per course and per term, out of 20: the student's class work,
 * their exam (the "composition"), the mean of the two, their rank, and how the class did.
 * Pure functions on the grades of a class: the collector reads, these compute.
 */

/** One grade as entered: an assessment of a course, with its own weight among the others. */
export interface StudentGrade {
  studentId: string;
  courseId: string;
  gradeType: string;
  score: number | null;
  max: number;
  weight: number;
}

export interface CourseResult {
  continuous: number | null;
  composition: number | null;
  average: number | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const out20 = (score: number, max: number) => (max > 0 ? (score / max) * 20 : 0);

/** The mean out of 20 of a set of grades, each by its weight; null when none has a score. */
function meanOf(grades: StudentGrade[]): number | null {
  const scored = grades.filter((g) => g.score !== null && g.max > 0);
  const weight = scored.reduce((total, g) => total + g.weight, 0);
  if (scored.length === 0 || weight <= 0) return null;
  return scored.reduce((total, g) => total + out20(g.score!, g.max) * g.weight, 0) / weight;
}

/**
 * The result of one student in one course: the class work is every grade but the exam, the
 * composition is the exam, and the average is the mean of the two or, when only one exists, that one.
 */
export function courseResult(grades: StudentGrade[]): CourseResult {
  const continuous = meanOf(grades.filter((g) => g.gradeType !== 'exam'));
  const composition = meanOf(grades.filter((g) => g.gradeType === 'exam'));
  const average =
    continuous !== null && composition !== null
      ? (continuous + composition) / 2
      : (continuous ?? composition);
  const rounded = (value: number | null) => (value === null ? null : round2(value));
  return {
    continuous: rounded(continuous),
    composition: rounded(composition),
    average: rounded(average),
  };
}

/** The results of every student of the class, course by course: studentId → courseId → result. */
export function classResults(grades: StudentGrade[]): Map<string, Map<string, CourseResult>> {
  const groups = new Map<string, StudentGrade[]>();
  for (const grade of grades) {
    const key = `${grade.studentId}\u0000${grade.courseId}`;
    groups.set(key, [...(groups.get(key) ?? []), grade]);
  }
  const results = new Map<string, Map<string, CourseResult>>();
  for (const [key, own] of groups) {
    const [studentId, courseId] = key.split('\u0000') as [string, string];
    const perCourse = results.get(studentId) ?? new Map<string, CourseResult>();
    perCourse.set(courseId, courseResult(own));
    results.set(studentId, perCourse);
  }
  return results;
}

/** The term of a student: points (average × coefficient), coefficients and the average out of 20. */
export function termResult(courses: Array<{ average: number | null; coefficient: number }>) {
  const counted = courses.filter(
    (c): c is { average: number; coefficient: number } => c.average !== null,
  );
  const points = counted.reduce((total, c) => total + c.average * c.coefficient, 0);
  const coefficient = counted.reduce((total, c) => total + c.coefficient, 0);
  return {
    points: round2(points),
    coefficient: round2(coefficient),
    average: coefficient > 0 ? round2(points / coefficient) : null,
  };
}

/** Where a value stands among others, the highest first; equal values share a place (1, 2, 2, 4). */
export function rankAmong(own: number, all: number[]): { position: number; of: number } {
  const ahead = all.filter((value) => round2(value) > round2(own)).length;
  return { position: ahead + 1, of: all.length };
}

/** How a class did: how many students, their mean, the weakest and the best. */
export function classStatsOf(averages: number[]) {
  if (averages.length === 0) return null;
  const total = averages.reduce((sum, value) => sum + value, 0);
  return {
    size: averages.length,
    average: round2(total / averages.length),
    min: round2(Math.min(...averages)),
    max: round2(Math.max(...averages)),
  };
}

/** The mean of a list of numbers out of 20, null when empty. */
export function meanOfValues(values: number[]): number | null {
  return values.length === 0 ? null : round2(values.reduce((s, v) => s + v, 0) / values.length);
}
