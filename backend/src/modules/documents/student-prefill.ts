import { and, asc, eq, inArray, isNull, max, sum } from 'drizzle-orm';
import { db } from '@/db';
import {
  academicPeriods,
  classes,
  enrollments,
  grades,
  parentStudents,
  parents,
  students,
} from '@/db/schema';
import { isActiveEnrollment } from '@/db/schema/enrollments';
import { GradesService } from '@/modules/grades/grades.service';
import { AppError } from '@/shared/errors/app-error';
import { schoolYearOf } from './collectors/bulletin.collector';
import { mentionOf, percentOf } from '@/modules/grading/grading';
import { gradingScaleOf } from '@/modules/grading/grading.service';

const gradesService = new GradesService();

/**
 * The percentage of the school year in a class, or null unless every course is
 * graded in every period of that year: a partial result must not be printed.
 */
async function yearPercentage(
  subSchoolId: string,
  studentId: string,
  classId: string,
  schoolYear: string,
  weighted: boolean,
): Promise<number | null> {
  const periods = (
    await db.select().from(academicPeriods).where(eq(academicPeriods.subSchoolId, subSchoolId))
  ).filter((period) => schoolYearOf(period.startDate) === schoolYear);
  if (periods.length === 0) return null;

  for (const period of periods) {
    try {
      await gradesService.ensureBulletinCanBeSigned(studentId, classId, period.id);
    } catch (error) {
      if (error instanceof AppError) return null;
      throw error;
    }
  }

  const rows = await db
    .select({
      score: sum(grades.score),
      max: sum(grades.maxScore),
      coefficient: max(grades.coefficient),
    })
    .from(grades)
    .where(
      and(
        eq(grades.studentId, studentId),
        eq(grades.classId, classId),
        inArray(
          grades.academicPeriodId,
          periods.map((period) => period.id),
        ),
      ),
    )
    .groupBy(grades.courseId);
  if (rows.length === 0) return null;
  return percentOf(
    rows.map((row) => ({
      score: row.score === null ? null : Number(row.score),
      max: Number(row.max),
      coefficient: Number(row.coefficient ?? 1),
    })),
    weighted,
  );
}

/**
 * What the records already know about a student, by the field keys of the base
 * templates. Whatever is unknown or ambiguous is left out, to be typed.
 */
export async function studentPrefill(
  subSchoolId: string,
  studentId: string,
  today = new Date(),
): Promise<Record<string, string>> {
  const [student] = await db
    .select()
    .from(students)
    .where(
      and(
        eq(students.id, studentId),
        eq(students.subSchoolId, subSchoolId),
        isNull(students.deletedAt),
      ),
    );
  if (!student) throw new AppError('NOT_FOUND', 'Élève introuvable', 404);

  const active = await db
    .select({ id: classes.id, name: classes.name })
    .from(enrollments)
    .innerJoin(classes, eq(classes.id, enrollments.classId))
    .where(
      and(
        eq(enrollments.studentId, studentId),
        eq(classes.subSchoolId, subSchoolId),
        isActiveEnrollment(),
      ),
    );
  // Several classes: only the person issuing knows which one is meant.
  const klass = active.length === 1 ? active[0] : undefined;

  const [parent] = await db
    .select({ firstName: parents.firstName, lastName: parents.lastName, phone: parents.phone })
    .from(parentStudents)
    .innerJoin(parents, eq(parents.id, parentStudents.parentId))
    .where(eq(parentStudents.studentId, studentId))
    .orderBy(asc(parents.lastName), asc(parents.firstName))
    .limit(1);

  const schoolYear = schoolYearOf(today);
  const scale = await gradingScaleOf(subSchoolId);
  const percent = klass
    ? await yearPercentage(subSchoolId, studentId, klass.id, schoolYear, scale.weighted)
    : null;

  const values: Record<string, string | null | undefined> = {
    studentName: `${student.firstName} ${student.lastName}`,
    birthDate: student.dateOfBirth,
    birthPlace: student.birthPlace,
    gender: student.gender === 'female' ? 'Féminin' : 'Masculin',
    address: student.address,
    enrollmentDate: student.enrollmentDate,
    className: klass?.name,
    schoolYear,
    parentName: parent && `${parent.firstName} ${parent.lastName}`,
    parentPhone: parent?.phone,
    percentage: percent === null ? null : String(Math.round(percent * 10) / 10),
    // Read from the exact result: rounding must not raise a mention.
    mention: percent === null ? null : mentionOf(percent, scale),
  };

  return Object.fromEntries(
    Object.entries(values).filter((entry): entry is [string, string] => !!entry[1]),
  );
}
