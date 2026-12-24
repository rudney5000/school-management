import { and, asc, eq, sql, sum } from 'drizzle-orm';
import type { BulletinPayload, Collector } from '@school-hub/documents';
import { db } from '@/db';
import { academicPeriods, classCourses, classes, courses, grades, students } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { schoolYearOf } from '@/shared/utils/school-year';
import { GradesService } from '@/modules/grades/grades.service';
import { mentionOf, percentOf, totalsOf } from '@/modules/grading/grading';
import { classCourseOfGrade, subjectCoefficient } from '@/modules/grading/class-course-coefficient';
import { assertPeriodClosed } from '@/modules/academic-periods/period-state';
import { gradingScaleOf } from '@/modules/grading/grading.service';
import { CouncilService } from '@/modules/council/council.service';
import { schoolIdentity } from './school-identity';

interface BulletinParams {
  studentId: string;
  classId: string;
  academicPeriodId: string;
}

const notFound = (what: string) => new AppError('NOT_FOUND', `${what} introuvable`, 404);

// Moved to shared/utils so the schema can use it; still exported from here for its importers.
export { schoolYearOf };

/**
 * Ranks by percentage, equal results share a position (1, 2, 2, 4).
 * `totals` holds every student of the class who has grades in the period.
 */
export function rankOf(
  studentId: string,
  totals: { studentId: string; obtained: number; max: number }[],
): { position: number; of: number } | null {
  const percent = (t: { obtained: number; max: number }) => (t.max > 0 ? t.obtained / t.max : 0);
  const own = totals.find((t) => t.studentId === studentId);
  if (!own) return null;
  const ahead = totals.filter((t) => percent(t) > percent(own)).length;
  return { position: ahead + 1, of: totals.length };
}

/**
 * Reads the bulletin of one student for one period. Every id is checked
 * against the sub-school the document is issued for: an id of another school
 * reads as not found.
 */
export class BulletinCollector implements Collector<BulletinParams, BulletinPayload> {
  private readonly grades = new GradesService();

  async collect(
    params: BulletinParams,
    ctx: { subSchoolId: string; preview?: boolean },
  ): Promise<BulletinPayload> {
    const { studentId, classId, academicPeriodId } = params;
    const { subSchoolId } = ctx;

    const school = await schoolIdentity(subSchoolId);
    if (!school) throw notFound('École');

    const [student] = await db
      .select()
      .from(students)
      .where(and(eq(students.id, studentId), eq(students.subSchoolId, subSchoolId)));
    if (!student) throw notFound('Élève');

    const [classRow] = await db
      .select()
      .from(classes)
      .where(and(eq(classes.id, classId), eq(classes.subSchoolId, subSchoolId)));
    if (!classRow) throw notFound('Classe');

    const [period] = await db
      .select()
      .from(academicPeriods)
      .where(
        and(eq(academicPeriods.id, academicPeriodId), eq(academicPeriods.subSchoolId, subSchoolId)),
      );
    if (!period) throw notFound('Période');
    // What is issued is official, and an open period's grades can still change. A
    // preview is only a look at where the grades stand: it asks neither.
    if (!ctx.preview) {
      await assertPeriodClosed(period.id);
      // Enrolled in the class, and a grade for every course of its curriculum.
      await this.grades.ensureBulletinCanBeSigned(studentId, classId, academicPeriodId);
    }

    // Several grades of one course (tests, exams) add up to one line.
    const rows = await db
      .select({
        course: courses.name,
        score: sum(grades.score),
        max: sum(grades.maxScore),
        coefficient: subjectCoefficient,
      })
      .from(grades)
      .innerJoin(courses, eq(courses.id, grades.courseId))
      .leftJoin(classCourses, classCourseOfGrade)
      .where(
        and(
          eq(grades.studentId, studentId),
          eq(grades.classId, classId),
          eq(grades.academicPeriodId, academicPeriodId),
        ),
      )
      .groupBy(courses.id, courses.name)
      .orderBy(asc(courses.name));

    // Every student of the class, course by course: the rank follows the same rule as the result.
    const classRows = await db
      .select({
        studentId: grades.studentId,
        score: sum(grades.score),
        max: sum(grades.maxScore),
        coefficient: subjectCoefficient,
      })
      .from(grades)
      .leftJoin(classCourses, classCourseOfGrade)
      .where(and(eq(grades.classId, classId), eq(grades.academicPeriodId, academicPeriodId)))
      .groupBy(grades.studentId, grades.courseId);

    const lines = rows.map((row) => ({
      course: row.course,
      score: row.score === null ? null : Number(row.score),
      max: Number(row.max),
      coefficient: Number(row.coefficient ?? 1),
    }));
    const scale = await gradingScaleOf(subSchoolId);
    const council = await new CouncilService().forReportCard(studentId, academicPeriodId);
    const classLines = new Map<string, typeof lines>();
    for (const row of classRows) {
      const own = classLines.get(row.studentId) ?? [];
      own.push({
        course: '',
        score: row.score === null ? null : Number(row.score),
        max: Number(row.max),
        coefficient: Number(row.coefficient ?? 1),
      });
      classLines.set(row.studentId, own);
    }

    return {
      school: { ...school, headName: null },
      student: {
        fullName: `${student.firstName} ${student.lastName}`,
        birthDate: student.dateOfBirth,
        gender: student.gender === 'female' ? 'F' : 'M',
        matricule: null,
      },
      class: { name: classRow.name, level: classRow.gradeLevel ?? classRow.name },
      period: { name: period.name, schoolYear: schoolYearOf(period.startDate) },
      rows: lines,
      totals: totalsOf(lines, scale),
      rank: rankOf(
        studentId,
        [...classLines].map(([id, own]) => ({
          studentId: id,
          obtained: percentOf(own, scale.weighted),
          max: 100,
        })),
      ),
      mention: mentionOf(percentOf(lines, scale.weighted), scale),
      // What the class council decided for this term, if it did.
      decision: council?.decision ?? null,
      councilRemark: council?.remark ?? null,
    };
  }
}
