import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { classes, enrollments, isActiveEnrollment, students } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import type { PromoteDto } from './promotions.schema';

/** `2026-2027` → `2027-2028`. */
export const nextSchoolYear = (year: string): string => {
  const first = Number(year.slice(0, 4)) + 1;
  return `${first}-${first + 1}`;
};

export type RosterStudent = {
  studentId: string;
  firstName: string;
  lastName: string;
  gender: 'male' | 'female';
  /** Where the student is already placed for the next year, if anywhere. */
  next: { enrollmentId: string; classId: string; className: string } | null;
};

export type Roster = {
  class: { id: string; name: string };
  schoolYear: string;
  nextSchoolYear: string;
  students: RosterStudent[];
};

export type PromotionResult = {
  schoolYear: string;
  created: number;
  /** Students who already had a place for the next year: left as they were. */
  skipped: string[];
};

export class PromotionsService {
  private async ownClass(classId: string, subSchoolId: string) {
    const [klass] = await db
      .select({ id: classes.id, name: classes.name })
      .from(classes)
      .where(and(eq(classes.id, classId), eq(classes.subSchoolId, subSchoolId)));
    if (!klass) throw new AppError('NOT_FOUND', 'Classe introuvable', 404);
    return klass;
  }

  /** The students of a class for the year that ends, and where each already goes next. */
  async roster(subSchoolId: string, classId: string, year: string): Promise<Roster> {
    const klass = await this.ownClass(classId, subSchoolId);

    const rows = await db
      .select({
        studentId: students.id,
        firstName: students.firstName,
        lastName: students.lastName,
        gender: students.gender,
      })
      .from(enrollments)
      .innerJoin(students, eq(students.id, enrollments.studentId))
      .where(
        and(
          eq(enrollments.classId, classId),
          eq(enrollments.schoolYear, year),
          eq(students.subSchoolId, subSchoolId),
          isActiveEnrollment(),
        ),
      )
      .orderBy(asc(students.lastName), asc(students.firstName));

    const next = nextSchoolYear(year);
    const placed = rows.length
      ? await db
          .select({
            studentId: enrollments.studentId,
            enrollmentId: enrollments.id,
            classId: enrollments.classId,
            className: classes.name,
          })
          .from(enrollments)
          .innerJoin(classes, eq(classes.id, enrollments.classId))
          .where(
            and(
              inArray(
                enrollments.studentId,
                rows.map((row) => row.studentId),
              ),
              eq(enrollments.schoolYear, next),
              isActiveEnrollment(),
            ),
          )
      : [];
    const placedBy = new Map(placed.map((row) => [row.studentId, row]));

    return {
      class: klass,
      schoolYear: year,
      nextSchoolYear: next,
      students: rows.map((row) => {
        const place = placedBy.get(row.studentId);
        return {
          ...row,
          next: place
            ? {
                enrollmentId: place.enrollmentId,
                classId: place.classId,
                className: place.className,
              }
            : null,
        };
      }),
    };
  }

  /**
   * Enrolls, for the next year, the students of a class who continue. All or nothing: a student
   * who is not in the class that year, or a class of another school, refuses the whole request.
   */
  async promote(subSchoolId: string, dto: PromoteDto): Promise<PromotionResult> {
    await this.ownClass(dto.fromClassId, subSchoolId);

    const targets = [...new Set(dto.moves.map((move) => move.toClassId))];
    const ownTargets = await db
      .select({ id: classes.id })
      .from(classes)
      .where(and(inArray(classes.id, targets), eq(classes.subSchoolId, subSchoolId)));
    if (ownTargets.length !== targets.length) {
      throw new AppError('NOT_FOUND', 'Classe introuvable', 404);
    }

    const studentIds = dto.moves.map((move) => move.studentId);
    const inClass = await db
      .select({ studentId: enrollments.studentId })
      .from(enrollments)
      .innerJoin(students, eq(students.id, enrollments.studentId))
      .where(
        and(
          eq(enrollments.classId, dto.fromClassId),
          eq(enrollments.schoolYear, dto.year),
          inArray(enrollments.studentId, studentIds),
          eq(students.subSchoolId, subSchoolId),
          isActiveEnrollment(),
        ),
      );
    if (inClass.length !== studentIds.length) {
      throw new AppError(
        'INVALID_STATE',
        "Un élève n'était pas dans cette classe cette année-là",
        422,
      );
    }

    const next = nextSchoolYear(dto.year);

    return db.transaction(async (tx) => {
      const already = await tx
        .select({ studentId: enrollments.studentId })
        .from(enrollments)
        .where(
          and(
            inArray(enrollments.studentId, studentIds),
            eq(enrollments.schoolYear, next),
            isActiveEnrollment(),
          ),
        );
      const skipped = new Set(already.map((row) => row.studentId));
      const toCreate = dto.moves.filter((move) => !skipped.has(move.studentId));

      if (toCreate.length > 0) {
        await tx.insert(enrollments).values(
          toCreate.map((move) => ({
            studentId: move.studentId,
            classId: move.toClassId,
            schoolYear: next,
            // The director chose the place: nothing is left to complete, unlike a first enrollment.
            status: 'complete' as const,
          })),
        );
      }

      return { schoolYear: next, created: toCreate.length, skipped: [...skipped] };
    });
  }
}
