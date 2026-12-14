import { and, eq } from 'drizzle-orm';
import type { Collector, EnrollmentPayload } from '@school-hub/documents';
import { db } from '@/db';
import {
  cities,
  classes,
  districts,
  enrollments,
  isActiveEnrollment,
  parentStudents,
  parents,
  schools,
  students,
  subSchools,
} from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { EnrollmentsService } from '@/modules/enrollments/enrollments.service';
import { schoolYearOf } from './bulletin.collector';

interface EnrollmentParams {
  studentId: string;
  enrollmentId: string;
}

const notFound = (what: string) => new AppError('NOT_FOUND', `${what} introuvable`, 404);

/** Age in completed years: a birthday later this year does not count yet. */
function ageOf(birthDate: string): number {
  const dob = new Date(birthDate);
  if (Number.isNaN(dob.getTime())) return 0;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const hasHadBirthday =
    today.getMonth() > dob.getMonth() ||
    (today.getMonth() === dob.getMonth() && today.getDate() >= dob.getDate());
  if (!hasHadBirthday) age -= 1;
  return Math.max(0, age);
}

/**
 * Reads the fiche d'inscription of one enrollment. The student, the class and
 * the enrollment are all checked against the sub-school the document is issued
 * for: an id of another school reads as not found. The required pieces must
 * have been validated, as they had to be before the document could be signed.
 */
export class EnrollmentCollector implements Collector<EnrollmentParams, EnrollmentPayload> {
  private readonly enrollments = new EnrollmentsService();

  async collect(
    params: EnrollmentParams,
    ctx: { subSchoolId: string },
  ): Promise<EnrollmentPayload> {
    const { studentId, enrollmentId } = params;
    const { subSchoolId } = ctx;

    const [enrollment] = await db
      .select()
      .from(enrollments)
      .where(
        and(
          eq(enrollments.id, enrollmentId),
          eq(enrollments.studentId, studentId),
          isActiveEnrollment(),
        ),
      );
    if (!enrollment) throw notFound('Inscription');

    const [student] = await db
      .select()
      .from(students)
      .where(and(eq(students.id, studentId), eq(students.subSchoolId, subSchoolId)));
    if (!student) throw notFound('Élève');

    const [classRow] = await db
      .select()
      .from(classes)
      .where(and(eq(classes.id, enrollment.classId), eq(classes.subSchoolId, subSchoolId)));
    if (!classRow) throw notFound('Classe');

    const [school] = await db
      .select({ name: subSchools.name, code: subSchools.code, city: cities.name })
      .from(subSchools)
      .innerJoin(schools, eq(schools.id, subSchools.schoolId))
      .innerJoin(districts, eq(districts.id, schools.districtId))
      .innerJoin(cities, eq(cities.id, districts.cityId))
      .where(eq(subSchools.id, subSchoolId));
    if (!school) throw notFound('École');

    // The enrollment can only be issued when every required piece is validated.
    await this.enrollments.ensureEnrollmentCanBeSigned(enrollment.id);

    const parent = await this.parentOf(student, subSchoolId);

    return {
      school: { ...school, headName: null },
      student: {
        fullName: `${student.firstName} ${student.lastName}`,
        birthDate: student.dateOfBirth ?? null,
        birthPlace: student.birthPlace ?? null,
        gender: student.gender === 'female' ? 'F' : 'M',
        age: ageOf(student.dateOfBirth),
        matricule: null,
      },
      parent: {
        fullName: parent ? `${parent.firstName} ${parent.lastName}` : null,
        phone: parent?.phone ?? null,
        email: parent?.email ?? null,
        address: parent?.address ?? null,
      },
      class: { name: classRow.name, level: classRow.gradeLevel ?? classRow.name },
      enrollment: {
        id: enrollment.id,
        date: enrollment.enrollmentDate.toISOString().slice(0, 10),
        schoolYear: schoolYearOf(enrollment.enrollmentDate),
      },
    };
  }

  /** The parent linked on the student record, else the first one linked to the student. */
  private async parentOf(
    student: typeof students.$inferSelect,
    subSchoolId: string,
  ): Promise<typeof parents.$inferSelect | null> {
    if (student.parentId) {
      const [parent] = await db
        .select()
        .from(parents)
        .where(and(eq(parents.id, student.parentId), eq(parents.subSchoolId, subSchoolId)));
      if (parent) return parent;
    }

    const [linked] = await db
      .select({ parent: parents })
      .from(parentStudents)
      .innerJoin(parents, eq(parents.id, parentStudents.parentId))
      .where(and(eq(parentStudents.studentId, student.id), eq(parents.subSchoolId, subSchoolId)))
      .limit(1);
    return linked?.parent ?? null;
  }
}
