import { and, asc, eq, isNotNull } from 'drizzle-orm';
import { db } from '@/db';
import { academicPeriods, classCourses, classes, courses, grades } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';

const notFound = (what: string) => new AppError('NOT_FOUND', `${what} introuvable`, 404);

const coefficientOf = (value: string | null): number | null =>
  value === null ? null : Number(value);

/**
 * The subjects of a class and the weight of each in its average. A subject belongs to a school; a
 * class has some of them, with a coefficient set once for the class, so that two teachers cannot
 * give the same subject two weights.
 */
export class ClassCoursesService {
  private async classOf(classId: string, subSchoolId: string) {
    const [row] = await db
      .select({ id: classes.id, name: classes.name })
      .from(classes)
      .where(and(eq(classes.id, classId), eq(classes.subSchoolId, subSchoolId)));
    if (!row) throw notFound('Classe');
    return row;
  }

  private async courseOf(courseId: string, subSchoolId: string) {
    const [row] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.id, courseId), eq(courses.subSchoolId, subSchoolId)));
    if (!row) throw notFound('Matière');
    return row;
  }

  /** Every subject of the school, and for each whether the class has it and with what weight. */
  async list(classId: string, subSchoolId: string) {
    const klass = await this.classOf(classId, subSchoolId);
    const rows = await db
      .select({
        courseId: courses.id,
        name: courses.name,
        code: courses.code,
        coefficient: classCourses.coefficient,
        linkId: classCourses.id,
      })
      .from(courses)
      .leftJoin(
        classCourses,
        and(eq(classCourses.courseId, courses.id), eq(classCourses.classId, classId)),
      )
      .where(eq(courses.subSchoolId, subSchoolId))
      .orderBy(asc(courses.name));

    return {
      class: klass,
      courses: rows.map((row) => ({
        courseId: row.courseId,
        name: row.name,
        code: row.code,
        linked: row.linkId !== null,
        coefficient: coefficientOf(row.coefficient),
      })),
    };
  }

  /** Grades given in this subject for this class, over periods that are closed. */
  private async hasClosedGrades(classId: string, courseId: string): Promise<boolean> {
    const [row] = await db
      .select({ id: grades.id })
      .from(grades)
      .innerJoin(academicPeriods, eq(academicPeriods.id, grades.academicPeriodId))
      .where(
        and(
          eq(grades.classId, classId),
          eq(grades.courseId, courseId),
          isNotNull(academicPeriods.closedAt),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  /**
   * Gives the subject to the class, or changes its coefficient. A coefficient that a closed period
   * already used is not changed: it would rewrite a report card that was official. The period is
   * reopened first, with its reason, as for any correction.
   */
  async set(
    classId: string,
    courseId: string,
    subSchoolId: string,
    coefficient: number | null | undefined,
  ) {
    await this.classOf(classId, subSchoolId);
    await this.courseOf(courseId, subSchoolId);

    const [existing] = await db
      .select()
      .from(classCourses)
      .where(and(eq(classCourses.classId, classId), eq(classCourses.courseId, courseId)));
    const next = coefficient === null || coefficient === undefined ? null : coefficient.toFixed(2);

    if (existing) {
      const changed =
        coefficient !== undefined && coefficientOf(existing.coefficient) !== coefficient;
      if (changed && (await this.hasClosedGrades(classId, courseId))) {
        throw new AppError(
          'COEFFICIENT_LOCKED',
          'Une période clôturée a déjà compté cette matière : rouvrez-la avant de changer son coefficient.',
          409,
        );
      }
      if (changed) {
        await db
          .update(classCourses)
          .set({ coefficient: next })
          .where(eq(classCourses.id, existing.id));
      }
    } else {
      await db
        .insert(classCourses)
        .values({ classId, courseId, coefficient: next })
        .onConflictDoNothing();
    }
  }

  /** Takes the subject away from the class; refused when grades were given in it. */
  async unlink(classId: string, courseId: string, subSchoolId: string) {
    await this.classOf(classId, subSchoolId);
    await this.courseOf(courseId, subSchoolId);

    const [given] = await db
      .select({ id: grades.id })
      .from(grades)
      .where(and(eq(grades.classId, classId), eq(grades.courseId, courseId)))
      .limit(1);
    if (given) {
      throw new AppError(
        'SUBJECT_HAS_GRADES',
        'Des notes ont été données dans cette matière pour cette classe : elle ne peut plus être retirée.',
        409,
      );
    }
    await db
      .delete(classCourses)
      .where(and(eq(classCourses.classId, classId), eq(classCourses.courseId, courseId)));
  }
}
