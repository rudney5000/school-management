import { and, asc, between, countDistinct, eq, inArray, sum } from 'drizzle-orm';
import type { BulletinPayload, Collector } from '@school-hub/documents';
import { db } from '@/db';
import {
  academicPeriods,
  classCourses,
  classes,
  courses,
  enrollments,
  grades,
  studentAttendances,
  students,
  teachers,
} from '@/db/schema';
import { isActiveEnrollment, isCurrentEnrollment } from '@/db/schema/enrollments';
import { AppError } from '@/shared/errors/app-error';
import { schoolYearOf } from '@/shared/utils/school-year';
import { GradesService } from '@/modules/grades/grades.service';
import { mentionOf, percentOf, totalsOf } from '@/modules/grading/grading';
import { classCourseOfGrade, subjectCoefficient } from '@/modules/grading/class-course-coefficient';
import { assertPeriodClosed } from '@/modules/academic-periods/period-state';
import { gradingScaleOf } from '@/modules/grading/grading.service';
import {
  classResults,
  classStatsOf,
  meanOfValues,
  rankAmong,
  termResult,
  type StudentGrade,
} from '@/modules/grading/report-card-stats';
import { CouncilService } from '@/modules/council/council.service';
import { schoolIdentity } from './school-identity';

interface BulletinParams {
  studentId: string;
  classId: string;
  academicPeriodId: string;
}

/** A date as `YYYY-MM-DD`, as the registers write it. */
const toDay = (value: string | Date) =>
  typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10);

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

const REGIME_LABELS: Record<string, string> = {
  day: 'Externe',
  boarding: 'Interne',
  half_boarding: 'Demi-pensionnaire',
};

/** The year before a school year `2025-2026`, as `2024-2025`. */
const yearBefore = (schoolYear: string): string => {
  const first = Number(schoolYear.slice(0, 4)) - 1;
  return `${first}-${first + 1}`;
};

/**
 * Reads the bulletin of one student for one period. Every id is checked
 * against the sub-school the document is issued for: an id of another school
 * reads as not found.
 */
export class BulletinCollector implements Collector<BulletinParams, BulletinPayload> {
  private readonly grades = new GradesService();

  /** A repeater: the year-end promotion decided they repeat the year before this one. */
  private async repeatsTheYear(studentId: string, schoolYear: string): Promise<boolean> {
    const [row] = await db
      .select({ id: enrollments.id })
      .from(enrollments)
      .where(
        and(
          eq(enrollments.studentId, studentId),
          eq(enrollments.schoolYear, yearBefore(schoolYear)),
          eq(enrollments.outcome, 'repeated'),
          isActiveEnrollment(),
        ),
      )
      .limit(1);
    return !!row;
  }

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
        courseId: courses.id,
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
        courseId: grades.courseId,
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

    const detail = await this.detail({
      studentId,
      classId,
      academicPeriodId,
      period,
      courseIds: rows.map((row) => row.courseId),
      coefficients: new Map(
        classRows.map((row) => [row.courseId, Number(row.coefficient ?? 1)] as const),
      ),
      scale,
    });

    return {
      school: { ...school, headName: null },
      student: {
        fullName: `${student.firstName} ${student.lastName}`,
        lastName: student.lastName.toUpperCase(),
        firstName: student.firstName,
        birthDate: student.dateOfBirth,
        birthPlace: student.birthPlace,
        address: student.address,
        gender: student.gender === 'female' ? 'F' : 'M',
        matricule: student.matricule,
        nationality: student.nationality,
        regime: student.regime ? (REGIME_LABELS[student.regime] ?? null) : null,
        assigned: student.stateAssigned === null ? null : student.stateAssigned ? 'Oui' : 'Non',
        repeater: (await this.repeatsTheYear(studentId, schoolYearOf(period.startDate)))
          ? 'Oui'
          : 'Non',
      },
      class: {
        name: classRow.name,
        level: classRow.gradeLevel ?? classRow.name,
        series: classRow.series,
        // The class as it stands, else the students it graded this term: a template prints it.
        size: detail.size > 0 ? detail.size : Math.max(detail.classStats?.size ?? 1, 1),
      },
      period: { name: period.name, schoolYear: schoolYearOf(period.startDate) },
      rows: lines.map((line, i) => ({ ...line, ...detail.rows[i] })),
      summary: detail.summary,
      classStats: detail.classStats,
      attendance: detail.attendance,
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
      // What the class council decided for this term, if it did. A term where it only recorded
      // conduct has no decision.
      decision: council?.decision || null,
      council: {
        distinction: council?.distinction ?? null,
        warnings: council?.warnings ?? 0,
        reprimands: council?.reprimands ?? 0,
        exclusionDays: council?.exclusionDays ?? 0,
      },
      councilRemark: council?.remark ?? null,
    };
  }

  /**
   * What a Congolese card adds to the sum of the grades, out of 20: per course the class work, the
   * exam, their mean, the rank and the average of the class; the term; how the class did; and the
   * days the student was away. The appreciation of a course is the mention of the school's own
   * scale for its average, so the school sets the thresholds where it sets its mentions.
   */
  private async detail(input: {
    studentId: string;
    classId: string;
    academicPeriodId: string;
    period: { startDate: string | Date; endDate: string | Date };
    courseIds: string[];
    coefficients: Map<string, number>;
    scale: Awaited<ReturnType<typeof gradingScaleOf>>;
  }) {
    const { studentId, classId, academicPeriodId, courseIds, coefficients, scale } = input;
    const everyGrade: StudentGrade[] = (
      await db
        .select({
          studentId: grades.studentId,
          courseId: grades.courseId,
          gradeType: grades.gradeType,
          score: grades.score,
          max: grades.maxScore,
          weight: grades.coefficient,
        })
        .from(grades)
        .where(and(eq(grades.classId, classId), eq(grades.academicPeriodId, academicPeriodId)))
    ).map((grade) => ({
      ...grade,
      score: grade.score === null ? null : Number(grade.score),
      max: Number(grade.max),
      weight: Number(grade.weight),
    }));
    const results = classResults(everyGrade);
    const own = results.get(studentId) ?? new Map();
    const averagesOf = (courseId: string) =>
      [...results.values()]
        .map((perCourse) => perCourse.get(courseId)?.average)
        .filter((value): value is number => value !== null && value !== undefined);

    // The teacher a class named for a subject, else the one of the subject itself.
    const teacherLinks = courseIds.length
      ? await db
          .select({
            courseId: courses.id,
            ofClass: classCourses.teacherId,
            ofCourse: courses.teacherId,
          })
          .from(courses)
          .leftJoin(
            classCourses,
            and(eq(classCourses.courseId, courses.id), eq(classCourses.classId, classId)),
          )
          .where(inArray(courses.id, courseIds))
      : [];
    const teacherIds = [
      ...new Set(
        teacherLinks.flatMap((link) => {
          const id = link.ofClass ?? link.ofCourse;
          return id ? [id] : [];
        }),
      ),
    ];
    const names = new Map(
      (teacherIds.length
        ? await db
            .select({ id: teachers.id, firstName: teachers.firstName, lastName: teachers.lastName })
            .from(teachers)
            .where(inArray(teachers.id, teacherIds))
        : []
      ).map((teacher) => [teacher.id, `${teacher.lastName.toUpperCase()} ${teacher.firstName}`]),
    );
    const teacherOf = new Map(
      teacherLinks.map((link) => {
        const id = link.ofClass ?? link.ofCourse;
        return [link.courseId, id ? (names.get(id) ?? null) : null] as const;
      }),
    );

    const rows = courseIds.map((courseId) => {
      const result = own.get(courseId);
      const average = result?.average ?? null;
      const everyone = averagesOf(courseId);
      return {
        teacher: teacherOf.get(courseId) ?? null,
        continuous: result?.continuous ?? null,
        composition: result?.composition ?? null,
        average,
        points:
          average === null
            ? null
            : Math.round(average * (coefficients.get(courseId) ?? 1) * 100) / 100,
        classAverage: meanOfValues(everyone),
        rank: average === null ? null : rankAmong(average, everyone),
        appreciation: average === null ? null : mentionOf((average / 20) * 100, scale),
      };
    });

    const termOf = (perCourse: Map<string, { average: number | null }>) =>
      termResult(
        [...perCourse].map(([courseId, result]) => ({
          average: result.average,
          coefficient: coefficients.get(courseId) ?? 1,
        })),
      );
    const summary = termOf(own);
    const classStats = classStatsOf(
      [...results.values()]
        .map((perCourse) => termOf(perCourse).average)
        .filter((value): value is number => value !== null),
    );

    const [{ size }] = await db
      .select({ size: countDistinct(enrollments.studentId) })
      .from(enrollments)
      .where(and(eq(enrollments.classId, classId), isCurrentEnrollment()));

    // Days, not lessons: a student absent from three lessons of one day was absent one day.
    const registers = await db
      .select({ date: studentAttendances.date, status: studentAttendances.status })
      .from(studentAttendances)
      .where(
        and(
          eq(studentAttendances.studentId, studentId),
          between(
            studentAttendances.date,
            toDay(input.period.startDate),
            toDay(input.period.endDate),
          ),
        ),
      );
    const daysOf = (statuses: string[]) =>
      new Set(registers.filter((row) => statuses.includes(row.status)).map((row) => row.date)).size;

    return {
      rows,
      summary: {
        points: summary.points,
        coefficient: summary.coefficient,
        average: summary.average,
      },
      classStats,
      size: Number(size),
      attendance: { absences: daysOf(['ABSENT', 'EXCUSED']), lates: daysOf(['LATE']) },
    };
  }
}
