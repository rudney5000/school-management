import { and, eq, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { classes, enrollments, parentStudents, students, users } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { currentClassByStudent } from '@/modules/classes/class-links';
import type { CreateStudentDto, UpdateStudentDto } from './students.schema';

export type StudentRecord = typeof students.$inferSelect;

/** A student with the class they are currently enrolled in, if any. */
export type StudentWithClass = StudentRecord & {
  classId: string | null;
  className: string | null;
};

export class StudentsService {
  async findAll(subSchoolId: string): Promise<StudentWithClass[]> {
    const rows = await db
      .select()
      .from(students)
      .where(and(eq(students.subSchoolId, subSchoolId), isNull(students.deletedAt)));

    const classOf = await currentClassByStudent(rows.map((row) => row.id));
    return rows.map((row) => ({
      ...row,
      classId: classOf.get(row.id)?.id ?? null,
      className: classOf.get(row.id)?.name ?? null,
    }));
  }

  async findById(id: string, subSchoolId: string): Promise<StudentRecord> {
    const [student] = await db
      .select()
      .from(students)
      .where(and(eq(students.id, id), eq(students.subSchoolId, subSchoolId)));

    if (!student) {
      throw new AppError('NOT_FOUND', 'Élève introuvable', 404);
    }

    return student;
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

      const [student] = await tx
        .insert(students)
        .values({
          subSchoolId: input.subSchoolId,
          parentId: input.parentId,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          phone: input.phone,
          address: input.address,
          gender: input.gender,
          dateOfBirth: input.dateOfBirth,
          birthPlace: input.birthPlace,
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

    const [student] = await db
      .update(students)
      .set({
        ...input,
        updatedAt: new Date(),
      })
      .where(and(eq(students.id, id), eq(students.subSchoolId, subSchoolId)))
      .returning();

    return student;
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

    return db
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
  }
}
