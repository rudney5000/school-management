import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';
import { db } from '@/db';
import {
  academicPeriods,
  classCourses,
  classes,
  courses,
  grades,
  teachers,
  teacherSchools,
} from '@/db/schema';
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
        teacherId: classCourses.teacherId,
        courseTeacherId: courses.teacherId,
      })
      .from(courses)
      .leftJoin(
        classCourses,
        and(eq(classCourses.courseId, courses.id), eq(classCourses.classId, classId)),
      )
      .where(eq(courses.subSchoolId, subSchoolId))
      .orderBy(asc(courses.name));

    const names = await this.teacherNames(
      rows.flatMap((row) => [row.teacherId, row.courseTeacherId]),
    );

    return {
      class: klass,
      courses: rows.map((row) => ({
        courseId: row.courseId,
        name: row.name,
        code: row.code,
        linked: row.linkId !== null,
        coefficient: coefficientOf(row.coefficient),
        /** The teacher this class named for the subject, if any. */
        teacherId: row.teacherId,
        teacherName: row.teacherId ? (names.get(row.teacherId) ?? null) : null,
        /** The teacher of the subject itself, who teaches it in the classes that name none. */
        courseTeacherId: row.courseTeacherId,
        courseTeacherName: row.courseTeacherId ? (names.get(row.courseTeacherId) ?? null) : null,
      })),
    };
  }

  private async teacherNames(ids: (string | null)[]): Promise<Map<string, string>> {
    const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
    if (wanted.length === 0) return new Map();
    const rows = await db
      .select({ id: teachers.id, firstName: teachers.firstName, lastName: teachers.lastName })
      .from(teachers)
      .where(inArray(teachers.id, wanted));
    return new Map(rows.map((t) => [t.id, `${t.firstName} ${t.lastName}`]));
  }

  /** A teacher who works in the school: only those can be named for a class. */
  private async assertTeacherOfSchool(teacherId: string, subSchoolId: string): Promise<void> {
    const [row] = await db
      .select({ teacherId: teacherSchools.teacherId })
      .from(teacherSchools)
      .where(
        and(eq(teacherSchools.teacherId, teacherId), eq(teacherSchools.subSchoolId, subSchoolId)),
      );
    if (!row) throw notFound('Enseignant');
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
   * Gives the subject to the class, or changes its coefficient or its teacher. What is not given
   * is left as it is. A coefficient that a closed period already used is not changed: it would
   * rewrite a report card that was official. The period is reopened first, with its reason, as
   * for any correction. The teacher is free to change at any time: the grades already entered
   * keep the teacher who gave them.
   */
  async set(
    classId: string,
    courseId: string,
    subSchoolId: string,
    changes: { coefficient?: number | null; teacherId?: string | null },
  ) {
    const { coefficient, teacherId } = changes;
    await this.classOf(classId, subSchoolId);
    await this.courseOf(courseId, subSchoolId);
    if (teacherId) await this.assertTeacherOfSchool(teacherId, subSchoolId);

    const [existing] = await db
      .select()
      .from(classCourses)
      .where(and(eq(classCourses.classId, classId), eq(classCourses.courseId, courseId)));
    const next = coefficient === null || coefficient === undefined ? null : coefficient.toFixed(2);

    if (existing) {
      const coefficientChanged =
        coefficient !== undefined && coefficientOf(existing.coefficient) !== coefficient;
      if (coefficientChanged && (await this.hasClosedGrades(classId, courseId))) {
        throw new AppError(
          'COEFFICIENT_LOCKED',
          'Une période clôturée a déjà compté cette matière : rouvrez-la avant de changer son coefficient.',
          409,
        );
      }
      const teacherChanged = teacherId !== undefined && existing.teacherId !== teacherId;
      if (coefficientChanged || teacherChanged) {
        await db
          .update(classCourses)
          .set({
            ...(coefficientChanged ? { coefficient: next } : {}),
            ...(teacherChanged ? { teacherId } : {}),
          })
          .where(eq(classCourses.id, existing.id));
      }
    } else {
      await db
        .insert(classCourses)
        .values({ classId, courseId, coefficient: next, teacherId: teacherId ?? null })
        .onConflictDoNothing();
    }
  }

  /** The subjects of a class that a closed period already counted. */
  private async lockedCourses(classId: string): Promise<Set<string>> {
    const rows = await db
      .selectDistinct({ courseId: grades.courseId })
      .from(grades)
      .innerJoin(academicPeriods, eq(academicPeriods.id, grades.academicPeriodId))
      .where(and(eq(grades.classId, classId), isNotNull(academicPeriods.closedAt)));
    return new Set(rows.map((row) => row.courseId));
  }

  /**
   * Gives a class the subjects and coefficients of another class of the school. It completes and
   * never overwrites: a subject the class lacks is added, a coefficient it lacks is filled in,
   * and what it already holds is kept, so a class set by hand is not undone. A subject that a
   * closed period already counted is left as it is, as setting it would rewrite a report card.
   */
  async copy(classId: string, fromClassId: string, subSchoolId: string) {
    if (classId === fromClassId) {
      throw new AppError('BAD_REQUEST', 'Choisissez une autre classe à copier', 400);
    }
    await this.classOf(classId, subSchoolId);
    await this.classOf(fromClassId, subSchoolId);

    const source = await db
      .select()
      .from(classCourses)
      .where(eq(classCourses.classId, fromClassId));
    const held = new Map(
      (await db.select().from(classCourses).where(eq(classCourses.classId, classId))).map((row) => [
        row.courseId,
        row,
      ]),
    );
    const locked = await this.lockedCourses(classId);

    const result = { added: 0, filled: 0, kept: 0, locked: 0 };
    const toAdd: { classId: string; courseId: string; coefficient: string | null }[] = [];
    const toFill: { id: string; coefficient: string }[] = [];

    for (const row of source) {
      const own = held.get(row.courseId);
      if (!own) {
        if (locked.has(row.courseId) && row.coefficient !== null) result.locked += 1;
        else {
          toAdd.push({ classId, courseId: row.courseId, coefficient: row.coefficient });
          result.added += 1;
        }
      } else if (own.coefficient === null && row.coefficient !== null) {
        if (locked.has(row.courseId)) result.locked += 1;
        else {
          toFill.push({ id: own.id, coefficient: row.coefficient });
          result.filled += 1;
        }
      } else {
        result.kept += 1;
      }
    }

    await db.transaction(async (tx) => {
      if (toAdd.length > 0) await tx.insert(classCourses).values(toAdd).onConflictDoNothing();
      for (const fill of toFill) {
        await tx
          .update(classCourses)
          .set({ coefficient: fill.coefficient })
          .where(and(eq(classCourses.id, fill.id), eq(classCourses.classId, classId)));
      }
    });
    return result;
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
