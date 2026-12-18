import { eq, and, inArray, type SQL } from 'drizzle-orm';
import { db } from '@/db';
import {
  classes,
  courses,
  enrollments,
  isActiveEnrollment,
  parentStudents,
  schedules,
  teachers,
  users,
} from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import type { CreateScheduleDto, UpdateScheduleDto } from './schedules.schema';

export type ScheduleRecord = typeof schedules.$inferSelect;

/** A slot as the timetable shows it: the row plus the names behind its three ids. */
export type ScheduleWithNames = ScheduleRecord & {
  class: { id: string; name: string };
  course: { id: string; name: string };
  teacher: { id: string; firstName: string; lastName: string };
};

export class SchedulesService {
  /** Slots matching `where`, each with the class, course and teacher it is about. */
  private async listWithNames(where: SQL | undefined): Promise<ScheduleWithNames[]> {
    const rows = await db
      .select({
        schedule: schedules,
        className: classes.name,
        courseName: courses.name,
        teacherFirstName: teachers.firstName,
        teacherLastName: teachers.lastName,
      })
      .from(schedules)
      .innerJoin(classes, eq(classes.id, schedules.classId))
      .innerJoin(courses, eq(courses.id, schedules.courseId))
      .innerJoin(teachers, eq(teachers.id, schedules.teacherId))
      .where(where);

    return rows.map((r) => ({
      ...r.schedule,
      class: { id: r.schedule.classId, name: r.className },
      course: { id: r.schedule.courseId, name: r.courseName },
      teacher: {
        id: r.schedule.teacherId,
        firstName: r.teacherFirstName,
        lastName: r.teacherLastName,
      },
    }));
  }

  /** `onlyClassIds`: a student or a parent reads only the timetable of the classes it concerns. */
  async findAll(subSchoolId: string, onlyClassIds?: string[] | null): Promise<ScheduleWithNames[]> {
    if (onlyClassIds && onlyClassIds.length === 0) return [];
    return this.listWithNames(
      and(
        eq(schedules.subSchoolId, subSchoolId),
        onlyClassIds ? inArray(schedules.classId, onlyClassIds) : undefined,
      ),
    );
  }

  async findById(id: string, subSchoolId: string): Promise<ScheduleRecord> {
    const [schedule] = await db
      .select()
      .from(schedules)
      .where(and(eq(schedules.id, id), eq(schedules.subSchoolId, subSchoolId)));

    if (!schedule) {
      throw new AppError('NOT_FOUND', 'Emploi du temps introuvable', 404);
    }
    return schedule;
  }

  async create(input: CreateScheduleDto): Promise<ScheduleRecord> {
    const [schedule] = await db
      .insert(schedules)
      .values({
        subSchoolId: input.subSchoolId,
        classId: input.classId,
        courseId: input.courseId,
        teacherId: input.teacherId,
        dayOfWeek: input.dayOfWeek,
        startTime: input.startTime,
        endTime: input.endTime,
        room: input.room,
        academicYear: input.academicYear,
        isLiveSession: input.isLiveSession,
        liveUrl: input.liveUrl,
      })
      .returning();

    return schedule;
  }

  async update(id: string, subSchoolId: string, input: UpdateScheduleDto): Promise<ScheduleRecord> {
    await this.findById(id, subSchoolId);

    const [schedule] = await db
      .update(schedules)
      .set({
        ...input,
      })
      .where(and(eq(schedules.id, id), eq(schedules.subSchoolId, subSchoolId)))
      .returning();

    return schedule;
  }

  async remove(id: string, subSchoolId: string): Promise<void> {
    await this.findById(id, subSchoolId);

    await db
      .delete(schedules)
      .where(and(eq(schedules.id, id), eq(schedules.subSchoolId, subSchoolId)));
  }

  async resolveSchedulesForParent(
    userId: string,
    subSchoolId: string,
  ): Promise<ScheduleWithNames[]> {
    const [userRecord] = await db
      .select({ parentId: users.parentId })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!userRecord?.parentId) {
      throw new AppError('FORBIDDEN', 'Aucun profil parent associé à ce compte', 403);
    }

    const childLinks = await db
      .select({ studentId: parentStudents.studentId })
      .from(parentStudents)
      .where(eq(parentStudents.parentId, userRecord.parentId));

    const studentIds = childLinks.map((l) => l.studentId);
    if (studentIds.length === 0) return [];

    const childEnrollments = await db
      .select({ classId: enrollments.classId })
      .from(enrollments)
      .where(and(inArray(enrollments.studentId, studentIds), isActiveEnrollment()));

    const classIds = [...new Set(childEnrollments.map((e) => e.classId))];
    if (classIds.length === 0) return [];

    return this.listWithNames(
      and(inArray(schedules.classId, classIds), eq(schedules.subSchoolId, subSchoolId)),
    );
  }
}
