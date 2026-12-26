import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import {
  academicPeriods,
  cities,
  classes,
  councilDecisions,
  countries,
  departments,
  districts,
  enrollments,
  isActiveEnrollment,
  schools,
  students,
  subSchools,
} from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { schoolYearOf } from '@/shared/utils/school-year';
import { gradingScaleOf } from '@/modules/grading/grading.service';
import { yearPercentages } from '@/modules/grading/year-percentage';
import { isLastLevel, nextClassOf } from './level-ladders';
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
  /** The percentage of the year, or null unless every course is graded in every period of it. */
  yearPercent: number | null;
  /** What the class council decided in the last term of the year, as the school wrote it. */
  councilDecision: string | null;
  /** What was already decided for the student at the end of this year, if anything. */
  outcome: 'promoted' | 'repeated' | 'graduated' | 'left' | null;
  /** Where the student is already placed for the next year, if anywhere. */
  next: { enrollmentId: string; classId: string; className: string } | null;
};

export type Roster = {
  class: { id: string; name: string };
  /** The class of the next level in the school system of the country, when it can be told. */
  suggestedClass: { id: string; name: string } | null;
  /** Nothing follows the level of this class in the school system: its students graduate. */
  lastLevel: boolean;
  /** How the school reads results: the unit they are shown in, and the pass mark in percent. */
  scale: { display: 'percent' | 'out_of_20'; passPercent: number };
  schoolYear: string;
  nextSchoolYear: string;
  students: RosterStudent[];
};

export type PromotionResult = {
  schoolYear: string;
  created: number;
  /** Students recorded as graduated or gone. */
  departed: number;
  /** Students who already had a place for the next year: left as they were. */
  skipped: string[];
};

export class PromotionsService {
  private async ownClass(classId: string, subSchoolId: string) {
    const [klass] = await db
      .select({
        id: classes.id,
        name: classes.name,
        gradeLevel: classes.gradeLevel,
        series: classes.series,
      })
      .from(classes)
      .where(and(eq(classes.id, classId), eq(classes.subSchoolId, subSchoolId)));
    if (!klass) throw new AppError('NOT_FOUND', 'Classe introuvable', 404);
    return klass;
  }

  /**
   * Where the students of `klass` usually go, in the school system of the country: the class of
   * the next level, or nothing at the last level.
   */
  private async nextOf(
    subSchoolId: string,
    klass: { id: string; name: string; gradeLevel: string | null; series: string | null },
  ): Promise<{ suggestedClass: { id: string; name: string } | null; lastLevel: boolean }> {
    const [place] = await db
      .select({ countryCode: countries.code })
      .from(subSchools)
      .innerJoin(schools, eq(schools.id, subSchools.schoolId))
      .innerJoin(districts, eq(districts.id, schools.districtId))
      .innerJoin(cities, eq(cities.id, districts.cityId))
      .innerJoin(departments, eq(departments.id, cities.departmentId))
      .innerJoin(countries, eq(countries.id, departments.countryId))
      .where(eq(subSchools.id, subSchoolId));
    if (!place) return { suggestedClass: null, lastLevel: false };

    const own = await db
      .select({
        id: classes.id,
        name: classes.name,
        gradeLevel: classes.gradeLevel,
        series: classes.series,
      })
      .from(classes)
      .where(eq(classes.subSchoolId, subSchoolId));
    const next = nextClassOf(place.countryCode, klass, own);
    return {
      suggestedClass: next ? { id: next.id, name: next.name } : null,
      lastLevel: isLastLevel(place.countryCode, klass.gradeLevel),
    };
  }

  /** The last council decision of the year for each student: later terms replace earlier ones. */
  private async councilDecisionsOf(subSchoolId: string, studentIds: string[], year: string) {
    if (studentIds.length === 0) return new Map<string, string>();
    const rows = await db
      .select({
        studentId: councilDecisions.studentId,
        decision: councilDecisions.decision,
        startDate: academicPeriods.startDate,
      })
      .from(councilDecisions)
      .innerJoin(academicPeriods, eq(academicPeriods.id, councilDecisions.academicPeriodId))
      .where(
        and(
          eq(councilDecisions.subSchoolId, subSchoolId),
          inArray(councilDecisions.studentId, studentIds),
        ),
      )
      .orderBy(asc(academicPeriods.startDate));
    const latest = new Map<string, string>();
    for (const row of rows) {
      // A term where the council only recorded conduct has no decision to carry.
      if (row.decision !== '' && schoolYearOf(row.startDate) === year) {
        latest.set(row.studentId, row.decision);
      }
    }
    return latest;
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
        outcome: enrollments.outcome,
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

    const scale = await gradingScaleOf(subSchoolId);
    const percents = await yearPercentages(
      subSchoolId,
      rows.map((row) => row.studentId),
      classId,
      year,
      scale.weighted,
    );
    const decisions = await this.councilDecisionsOf(
      subSchoolId,
      rows.map((row) => row.studentId),
      year,
    );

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
      class: { id: klass.id, name: klass.name },
      ...(await this.nextOf(subSchoolId, klass)),
      scale: { display: scale.display, passPercent: scale.passPercent },
      schoolYear: year,
      nextSchoolYear: next,
      students: rows.map((row) => {
        const place = placedBy.get(row.studentId);
        return {
          ...row,
          yearPercent: percents.get(row.studentId) ?? null,
          councilDecision: decisions.get(row.studentId) ?? null,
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
    if (targets.length > 0) {
      const ownTargets = await db
        .select({ id: classes.id })
        .from(classes)
        .where(and(inArray(classes.id, targets), eq(classes.subSchoolId, subSchoolId)));
      if (ownTargets.length !== targets.length) {
        throw new AppError('NOT_FOUND', 'Classe introuvable', 404);
      }
    }

    const studentIds = [...dto.moves, ...dto.departures].map((entry) => entry.studentId);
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
      const departed = dto.departures.filter((entry) => !skipped.has(entry.studentId));

      // What became of each student, on the enrollment of the year that ends.
      const outcomes = [
        ...toCreate.map((move) => ({
          studentId: move.studentId,
          outcome:
            move.toClassId === dto.fromClassId ? ('repeated' as const) : ('promoted' as const),
        })),
        ...departed,
      ];
      for (const outcome of ['promoted', 'repeated', 'graduated', 'left'] as const) {
        const ids = outcomes.filter((entry) => entry.outcome === outcome).map((e) => e.studentId);
        if (ids.length === 0) continue;
        await tx
          .update(enrollments)
          .set({ outcome })
          .where(
            and(
              eq(enrollments.classId, dto.fromClassId),
              eq(enrollments.schoolYear, dto.year),
              inArray(enrollments.studentId, ids),
              isActiveEnrollment(),
            ),
          );
      }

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

      return {
        schoolYear: next,
        created: toCreate.length,
        departed: departed.length,
        skipped: [...skipped],
      };
    });
  }
}
