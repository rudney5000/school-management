import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '@/db';
import {
  classes,
  enrollments,
  isCurrentEnrollment,
  parentStudents,
  students,
  users,
} from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { schoolYearOf } from '@/shared/utils/school-year';
import { isUniqueViolation } from '@/shared/utils/pg-errors';
import { nextMatricules, yearOfDate } from './matricule';
import { currentClassByStudent } from '@/modules/classes/class-links';
import { StudentPhotoService } from '@/modules/students/photo/student-photo.service';
import type { CreateStudentDto, UpdateStudentDto } from './students.schema';

export type StudentRecord = typeof students.$inferSelect;

/** A student with the class they are currently enrolled in, if any, and whether they have a photo. */
export type StudentWithClass = StudentRecord & {
  classId: string | null;
  className: string | null;
  hasPhoto: boolean;
};

const matriculeTaken = () =>
  new AppError('CONFLICT', 'Ce matricule est déjà donné à un autre élève du campus', 409);

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class StudentsService {
  private readonly photos = new StudentPhotoService();

  /** `onlyIds`: a student, a parent or a teacher reads only the students it may. */
  async findAll(subSchoolId: string, onlyIds?: string[] | null): Promise<StudentWithClass[]> {
    if (onlyIds && onlyIds.length === 0) return [];
    const rows = await db
      .select()
      .from(students)
      .where(
        and(
          eq(students.subSchoolId, subSchoolId),
          isNull(students.deletedAt),
          onlyIds ? inArray(students.id, onlyIds) : undefined,
        ),
      );

    const classOf = await currentClassByStudent(rows.map((row) => row.id));
    const withPhoto = await this.photos.hasPhoto(rows.map((row) => row.id));
    return rows.map((row) => ({
      ...row,
      classId: classOf.get(row.id)?.id ?? null,
      className: classOf.get(row.id)?.name ?? null,
      hasPhoto: withPhoto.has(row.id),
    }));
  }

  async findById(id: string, subSchoolId: string): Promise<StudentRecord & { hasPhoto: boolean }> {
    const [student] = await db
      .select()
      .from(students)
      .where(and(eq(students.id, id), eq(students.subSchoolId, subSchoolId)));

    if (!student) {
      throw new AppError('NOT_FOUND', 'Élève introuvable', 404);
    }

    return { ...student, hasPhoto: (await this.photos.hasPhoto([student.id])).has(student.id) };
  }

  async findUnassigned(subSchoolId: string): Promise<StudentRecord[]> {
    return db
      .select()
      .from(students)
      .where(
        and(
          eq(students.subSchoolId, subSchoolId),
          isNull(students.parentId),
          isNull(students.deletedAt),
        ),
      );
  }

  async create(input: CreateStudentDto): Promise<StudentRecord> {
    try {
      return await this.createIn(input);
    } catch (error) {
      if (isUniqueViolation(error) && input.matricule) throw matriculeTaken();
      throw error;
    }
  }

  private createIn(input: CreateStudentDto): Promise<StudentRecord> {
    return db.transaction(async (tx) => {
      if (input.classId) {
        const [klass] = await tx
          .select({ id: classes.id })
          .from(classes)
          .where(and(eq(classes.id, input.classId), eq(classes.subSchoolId, input.subSchoolId)))
          .limit(1);
        if (!klass) {
          throw new AppError('NOT_FOUND', 'Classe introuvable', 404);
        }
      }

      const matricule =
        input.matricule ??
        (await nextMatricules(tx, input.subSchoolId, [yearOfDate(input.enrollmentDate)]))[0];

      const [student] = await tx
        .insert(students)
        .values({
          subSchoolId: input.subSchoolId,
          parentId: input.parentId,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email ?? null,
          phone: input.phone,
          address: input.address,
          gender: input.gender,
          dateOfBirth: input.dateOfBirth,
          birthPlace: input.birthPlace,
          matricule,
          nationality: input.nationality,
          regime: input.regime,
          stateAssigned: input.stateAssigned,
          enrollmentDate: input.enrollmentDate,
          isActive: input.isActive,
        })
        .returning();

      if (input.classId) {
        await tx.insert(enrollments).values({ studentId: student.id, classId: input.classId });
      }

      if (input.parentId) {
        await tx
          .insert(parentStudents)
          .values({ parentId: input.parentId, studentId: student.id })
          .onConflictDoNothing();
      }

      return student;
    });
  }

  async update(id: string, subSchoolId: string, input: UpdateStudentDto): Promise<StudentRecord> {
    await this.findById(id, subSchoolId);
    const { classId, ...fields } = input;

    try {
      return await this.updateIn(id, subSchoolId, classId, fields);
    } catch (error) {
      if (isUniqueViolation(error) && fields.matricule) throw matriculeTaken();
      throw error;
    }
  }

  private updateIn(
    id: string,
    subSchoolId: string,
    classId: string | null | undefined,
    fields: Omit<UpdateStudentDto, 'classId'>,
  ): Promise<StudentRecord> {
    return db.transaction(async (tx) => {
      const [student] = await tx
        .update(students)
        .set({
          ...fields,
          updatedAt: new Date(),
        })
        .where(and(eq(students.id, id), eq(students.subSchoolId, subSchoolId)))
        .returning();

      if (classId !== undefined) {
        await this.moveToClass(tx, id, subSchoolId, classId);
      }

      return student;
    });
  }

  /**
   * Puts the student in one class for this school year, or in none when `classId` is null. The
   * enrollment of this year is moved rather than replaced, so the documents attached to it stay;
   * the other ones of this year are archived (ADR-011). The years before and after are the
   * history and the year-end promotion: they are left as they are. A student who was only in a
   * class of an earlier year is enrolled in the new one.
   */
  private async moveToClass(
    tx: Tx,
    studentId: string,
    subSchoolId: string,
    classId: string | null,
  ): Promise<void> {
    if (classId) {
      const [klass] = await tx
        .select({ id: classes.id })
        .from(classes)
        .where(and(eq(classes.id, classId), eq(classes.subSchoolId, subSchoolId)))
        .limit(1);
      if (!klass) {
        throw new AppError('NOT_FOUND', 'Classe introuvable', 404);
      }
    }

    // What counts now: the enrollments of this year, or the last year's while there is none.
    const current = await tx
      .select({
        id: enrollments.id,
        classId: enrollments.classId,
        schoolYear: enrollments.schoolYear,
      })
      .from(enrollments)
      .where(and(eq(enrollments.studentId, studentId), isCurrentEnrollment()))
      .orderBy(desc(enrollments.enrollmentDate));

    const thisYear = schoolYearOf(new Date());
    const ofThisYear = current.filter((e) => e.schoolYear === thisYear);
    const keep = classId
      ? (ofThisYear.find((e) => e.classId === classId) ?? ofThisYear[0])
      : undefined;

    // To take the student out of every class, the last year's one they are kept in goes as well.
    for (const enrollment of classId ? ofThisYear : current) {
      if (enrollment.id === keep?.id) continue;
      await tx
        .update(enrollments)
        .set({ archivedAt: new Date() })
        .where(eq(enrollments.id, enrollment.id));
    }

    if (!classId) return;

    if (!keep) {
      await tx.insert(enrollments).values({ studentId, classId });
    } else if (keep.classId !== classId) {
      await tx.update(enrollments).set({ classId }).where(eq(enrollments.id, keep.id));
    }
  }

  /**
   * Gives a matricule to the students of the campus that have none, the oldest first, by the year
   * they were enrolled in. Students who already have one are left as they are.
   */
  async assignMissingMatricules(subSchoolId: string): Promise<{ assigned: number }> {
    return db.transaction(async (tx) => {
      const missing = await tx
        .select({ id: students.id, enrollmentDate: students.enrollmentDate })
        .from(students)
        .where(
          and(
            eq(students.subSchoolId, subSchoolId),
            isNull(students.matricule),
            isNull(students.deletedAt),
          ),
        )
        .orderBy(students.enrollmentDate, students.createdAt, students.id);
      if (missing.length === 0) return { assigned: 0 };

      const numbers = await nextMatricules(
        tx,
        subSchoolId,
        missing.map((row) => yearOfDate(row.enrollmentDate)),
      );
      for (const [i, row] of missing.entries()) {
        await tx
          .update(students)
          .set({ matricule: numbers[i], updatedAt: new Date() })
          .where(eq(students.id, row.id));
      }
      return { assigned: missing.length };
    });
  }

  async softDelete(id: string, subSchoolId: string): Promise<void> {
    await this.findById(id, subSchoolId);

    await db
      .update(students)
      .set({ deletedAt: new Date() })
      .where(and(eq(students.id, id), eq(students.subSchoolId, subSchoolId)));
  }

  async resolveChildrenForParent(userId: string, subSchoolId: string) {
    const [userRecord] = await db
      .select({ parentId: users.parentId })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!userRecord?.parentId) {
      throw new AppError('FORBIDDEN', 'Aucun profil parent associé à ce compte', 403);
    }

    const children = await db
      .select({
        id: students.id,
        firstName: students.firstName,
        lastName: students.lastName,
        email: students.email,
        phone: students.phone,
        address: students.address,
        gender: students.gender,
        image: students.image,
        dateOfBirth: students.dateOfBirth,
        birthPlace: students.birthPlace,
        matricule: students.matricule,
        nationality: students.nationality,
        regime: students.regime,
        stateAssigned: students.stateAssigned,
        enrollmentDate: students.enrollmentDate,
        subSchoolId: students.subSchoolId,
        parentId: students.parentId,
        isActive: students.isActive,
        createdAt: students.createdAt,
        updatedAt: students.updatedAt,
      })
      .from(students)
      .innerJoin(parentStudents, eq(parentStudents.studentId, students.id))
      .where(
        and(
          eq(parentStudents.parentId, userRecord.parentId),
          eq(students.subSchoolId, subSchoolId),
          isNull(students.deletedAt),
        ),
      );

    const withPhoto = await this.photos.hasPhoto(children.map((child) => child.id));
    return children.map((child) => ({ ...child, hasPhoto: withPhoto.has(child.id) }));
  }
}
