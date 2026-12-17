import { and, asc, between, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { asActor } from '@/lib/sync/as-actor';
import { assertDirectEditAllowed } from '@/lib/sync/direct-edit';
import {
  parentStudents,
  studentAttendances,
  students,
  teacherAttendances,
  teachers,
  users,
} from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import {
  AttendanceQueryDto,
  BulkUpsertStudentAttendanceDto,
  BulkUpsertTeacherAttendanceDto,
  CreateStudentAttendanceDto,
  CreateTeacherAttendanceDto,
  UpdateStudentAttendanceDto,
  UpdateTeacherAttendanceDto,
  AttendanceSummaryQueryDto,
} from '@/modules/attendances/attendances.schema';

export type StudentAttendanceRecord = typeof studentAttendances.$inferSelect;
export type TeacherAttendanceRecord = typeof teacherAttendances.$inferSelect;

export type PaginatedResult<T> = {
  data: T[];
  total: number;
  page: number;
  limit: number;
};

export type TeacherAttendanceWithName = TeacherAttendanceRecord & {
  firstName: string;
  lastName: string;
};

/** Refuses a write about a student of another sub-school. */
async function assertStudentsIn(subSchoolId: string, studentIds: string[]): Promise<void> {
  const ids = [...new Set(studentIds)];
  const found = await db
    .select({ id: students.id })
    .from(students)
    .where(and(inArray(students.id, ids), eq(students.subSchoolId, subSchoolId)));
  if (found.length !== ids.length) {
    throw new AppError('NOT_FOUND', 'Élève introuvable dans cette sous-école', 404);
  }
}

export class StudentAttendanceService {
  async findAll(query: AttendanceQueryDto): Promise<PaginatedResult<StudentAttendanceRecord>> {
    const { subSchoolId, from, to, status, page, limit, ids } = query;
    const offset = (page - 1) * limit;

    const conditions = [eq(studentAttendances.subSchoolId, subSchoolId)];
    if (from && to) conditions.push(between(studentAttendances.date, from, to));
    else if (from) conditions.push(gte(studentAttendances.date, from));
    else if (to) conditions.push(lte(studentAttendances.date, to));
    if (status) conditions.push(eq(studentAttendances.status, status));
    if (ids) conditions.push(inArray(studentAttendances.studentId, ids));

    const [rows, [{ total }]] = await Promise.all([
      db
        .select()
        .from(studentAttendances)
        .where(and(...conditions))
        // A stable order, or two pages could repeat a record and skip another.
        .orderBy(asc(studentAttendances.date), asc(studentAttendances.id))
        .limit(limit)
        .offset(offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(studentAttendances)
        .where(and(...conditions)),
    ]);

    return { data: rows, total, page, limit };
  }

  async findAllForParent(
    userId: string,
    query: AttendanceQueryDto,
  ): Promise<PaginatedResult<StudentAttendanceRecord>> {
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
    if (studentIds.length === 0) {
      return { data: [], total: 0, page: query.page, limit: query.limit };
    }

    const { subSchoolId, from, to, status, page, limit, ids } = query;
    const offset = (page - 1) * limit;

    const conditions = [
      inArray(studentAttendances.studentId, studentIds),
      eq(studentAttendances.subSchoolId, subSchoolId),
    ];
    if (from && to) conditions.push(between(studentAttendances.date, from, to));
    else if (from) conditions.push(gte(studentAttendances.date, from));
    else if (to) conditions.push(lte(studentAttendances.date, to));
    if (status) conditions.push(eq(studentAttendances.status, status));
    if (ids) conditions.push(inArray(studentAttendances.studentId, ids));

    const [rows, [{ total }]] = await Promise.all([
      db
        .select()
        .from(studentAttendances)
        .where(and(...conditions))
        // A stable order, or two pages could repeat a record and skip another.
        .orderBy(asc(studentAttendances.date), asc(studentAttendances.id))
        .limit(limit)
        .offset(offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(studentAttendances)
        .where(and(...conditions)),
    ]);

    return { data: rows, total, page, limit };
  }

  async findById(id: string, subSchoolId: string): Promise<StudentAttendanceRecord> {
    const [row] = await db
      .select()
      .from(studentAttendances)
      .where(and(eq(studentAttendances.id, id), eq(studentAttendances.subSchoolId, subSchoolId)));

    if (!row) {
      throw new AppError('NOT_FOUND', 'Présence introuvable', 404);
    }

    return row;
  }

  /**
   * `input.teacherId` must already be resolved by the caller (see
   * `resolveEntryTeachers`); `recordedBy` is the account that typed it.
   */
  async create(
    input: CreateStudentAttendanceDto,
    recordedBy: string,
  ): Promise<StudentAttendanceRecord> {
    await assertDirectEditAllowed(input.subSchoolId);
    await assertStudentsIn(input.subSchoolId, [input.studentId]);

    const [row] = await db
      .insert(studentAttendances)
      .values({
        subSchoolId: input.subSchoolId,
        studentId: input.studentId,
        classId: input.classId,
        courseId: input.courseId,
        teacherId: input.teacherId,
        date: input.date,
        status: input.status,
        reason: input.reason,
        note: input.note,
        recordedBy,
      })
      .returning();

    return row;
  }

  async bulkUpsert(
    input: BulkUpsertStudentAttendanceDto,
    recordedBy: string,
  ): Promise<StudentAttendanceRecord[]> {
    const { subSchoolId, date, records } = input;
    await assertDirectEditAllowed(subSchoolId);
    await assertStudentsIn(
      subSchoolId,
      records.map((r) => r.studentId),
    );

    const globalRecords = records.filter((r) => !r.courseId);
    const courseRecords = records.filter((r) => !!r.courseId);

    // A correction replaces who recorded it and for whom, with the status.
    const onCorrection = {
      status: sql`excluded.status`,
      reason: sql`excluded.reason`,
      teacherId: sql`excluded.teacher_id`,
      recordedBy: sql`excluded.recorded_by`,
      notedAt: new Date(),
    };

    const results: StudentAttendanceRecord[] = [];

    if (globalRecords.length > 0) {
      const rows = await db
        .insert(studentAttendances)
        .values(globalRecords.map((r) => ({ subSchoolId, date, ...r, courseId: null, recordedBy })))
        .onConflictDoUpdate({
          target: [studentAttendances.studentId, studentAttendances.date],
          targetWhere: sql`${studentAttendances.courseId} IS NULL`,
          set: onCorrection,
        })
        .returning();
      results.push(...rows);
    }

    if (courseRecords.length > 0) {
      const rows = await db
        .insert(studentAttendances)
        .values(courseRecords.map((r) => ({ subSchoolId, date, ...r, recordedBy })))
        .onConflictDoUpdate({
          target: [
            studentAttendances.studentId,
            studentAttendances.date,
            studentAttendances.courseId,
          ],
          targetWhere: sql`${studentAttendances.courseId} IS NOT NULL`,
          set: onCorrection,
        })
        .returning();
      results.push(...rows);
    }

    return results;
  }

  /** `teacherId` undefined leaves the recorded teacher as it is. */
  async update(
    id: string,
    subSchoolId: string,
    changes: Omit<UpdateStudentAttendanceDto, 'teacherId'>,
    author: { recordedBy: string; teacherId: string | null | undefined },
  ): Promise<StudentAttendanceRecord> {
    await assertDirectEditAllowed(subSchoolId);
    await this.findById(id, subSchoolId);

    const [row] = await db
      .update(studentAttendances)
      .set({
        ...changes,
        recordedBy: author.recordedBy,
        ...(author.teacherId !== undefined ? { teacherId: author.teacherId } : {}),
      })
      .where(and(eq(studentAttendances.id, id), eq(studentAttendances.subSchoolId, subSchoolId)))
      .returning();

    return row;
  }

  async delete(id: string, subSchoolId: string, actorId?: string): Promise<void> {
    await assertDirectEditAllowed(subSchoolId);
    await this.findById(id, subSchoolId);

    await asActor(actorId, (tx) =>
      tx
        .delete(studentAttendances)
        .where(and(eq(studentAttendances.id, id), eq(studentAttendances.subSchoolId, subSchoolId))),
    );
  }
}

export class TeacherAttendanceService {
  async findAll(query: AttendanceQueryDto): Promise<PaginatedResult<TeacherAttendanceRecord>> {
    const { subSchoolId, from, to, status, page, limit, ids } = query;
    const offset = (page - 1) * limit;

    const conditions = [eq(teacherAttendances.subSchoolId, subSchoolId)];
    if (from && to) conditions.push(between(teacherAttendances.date, from, to));
    else if (from) conditions.push(gte(teacherAttendances.date, from));
    else if (to) conditions.push(lte(teacherAttendances.date, to));
    if (status) conditions.push(eq(teacherAttendances.status, status));
    if (ids) conditions.push(inArray(teacherAttendances.teacherId, ids));

    const [rows, [{ total }]] = await Promise.all([
      db
        .select()
        .from(teacherAttendances)
        .where(and(...conditions))
        // A stable order, or two pages could repeat a record and skip another.
        .orderBy(asc(teacherAttendances.date), asc(teacherAttendances.id))
        .limit(limit)
        .offset(offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(teacherAttendances)
        .where(and(...conditions)),
    ]);

    return { data: rows, total, page, limit };
  }

  async findAllForParent(
    userId: string,
    query: AttendanceQueryDto,
  ): Promise<PaginatedResult<TeacherAttendanceWithName>> {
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
    if (studentIds.length === 0) {
      return { data: [], total: 0, page: query.page, limit: query.limit };
    }

    const teacherLinks = await db
      .selectDistinct({ teacherId: studentAttendances.teacherId })
      .from(studentAttendances)
      .where(inArray(studentAttendances.studentId, studentIds));

    const teacherIds = teacherLinks
      .map((l) => l.teacherId)
      .filter((id): id is string => id !== null);

    if (teacherIds.length === 0) {
      return { data: [], total: 0, page: query.page, limit: query.limit };
    }

    const { subSchoolId, from, to, status, page, limit, ids } = query;
    const offset = (page - 1) * limit;

    const conditions = [
      inArray(teacherAttendances.teacherId, teacherIds),
      eq(teacherAttendances.subSchoolId, subSchoolId),
    ];
    if (from && to) conditions.push(between(teacherAttendances.date, from, to));
    else if (from) conditions.push(gte(teacherAttendances.date, from));
    else if (to) conditions.push(lte(teacherAttendances.date, to));
    if (status) conditions.push(eq(teacherAttendances.status, status));
    if (ids) conditions.push(inArray(teacherAttendances.teacherId, ids));

    const [rows, [{ total }]] = await Promise.all([
      db
        .select({
          id: teacherAttendances.id,
          subSchoolId: teacherAttendances.subSchoolId,
          teacherId: teacherAttendances.teacherId,
          date: teacherAttendances.date,
          status: teacherAttendances.status,
          reason: teacherAttendances.reason,
          notedAt: teacherAttendances.notedAt,
          firstName: teachers.firstName,
          lastName: teachers.lastName,
        })
        .from(teacherAttendances)
        .innerJoin(teachers, eq(teacherAttendances.teacherId, teachers.id))
        .where(and(...conditions))
        // A stable order, or two pages could repeat a record and skip another.
        .orderBy(asc(teacherAttendances.date), asc(teacherAttendances.id))
        .limit(limit)
        .offset(offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(teacherAttendances)
        .where(and(...conditions)),
    ]);

    return { data: rows, total, page, limit };
  }

  async findById(id: string, subSchoolId: string): Promise<TeacherAttendanceRecord> {
    const [row] = await db
      .select()
      .from(teacherAttendances)
      .where(and(eq(teacherAttendances.id, id), eq(teacherAttendances.subSchoolId, subSchoolId)));

    if (!row) {
      throw new AppError('NOT_FOUND', 'Présence enseignant introuvable', 404);
    }

    return row;
  }

  async create(input: CreateTeacherAttendanceDto): Promise<TeacherAttendanceRecord> {
    const [row] = await db
      .insert(teacherAttendances)
      .values({
        subSchoolId: input.subSchoolId,
        teacherId: input.teacherId,
        date: input.date,
        status: input.status,
        reason: input.reason,
      })
      .returning();

    return row;
  }

  async bulkUpsert(input: BulkUpsertTeacherAttendanceDto): Promise<TeacherAttendanceRecord[]> {
    const { subSchoolId, date, records } = input;

    return db
      .insert(teacherAttendances)
      .values(
        records.map((r) => ({
          subSchoolId,
          date,
          teacherId: r.teacherId,
          status: r.status,
          reason: r.reason ?? null,
        })),
      )
      .onConflictDoUpdate({
        target: [teacherAttendances.teacherId, teacherAttendances.date],
        set: {
          status: sql`excluded.status`,
          reason: sql`excluded.reason`,
          notedAt: new Date(),
        },
      })
      .returning();
  }

  async update(
    id: string,
    subSchoolId: string,
    input: UpdateTeacherAttendanceDto,
  ): Promise<TeacherAttendanceRecord> {
    await this.findById(id, subSchoolId);

    const [row] = await db
      .update(teacherAttendances)
      .set({ ...input })
      .where(and(eq(teacherAttendances.id, id), eq(teacherAttendances.subSchoolId, subSchoolId)))
      .returning();

    return row;
  }

  async delete(id: string, subSchoolId: string): Promise<void> {
    await this.findById(id, subSchoolId);

    await db
      .delete(teacherAttendances)
      .where(and(eq(teacherAttendances.id, id), eq(teacherAttendances.subSchoolId, subSchoolId)));
  }
}

export type AttendanceCounts = Record<'present' | 'absent' | 'late' | 'excused', number>;

export interface AttendanceSummary {
  students: AttendanceCounts;
  teachers: AttendanceCounts;
  /** Only the months that have at least one record, oldest first. */
  months: { month: string; students: AttendanceCounts; teachers: AttendanceCounts }[];
}

const noCounts = (): AttendanceCounts => ({ present: 0, absent: 0, late: 0, excused: 0 });

/**
 * Counts of a period, made by the database: the lists above are paged, so a
 * total computed from them would stop at the first page.
 */
export class AttendanceSummaryService {
  private countByMonth(
    table: typeof studentAttendances | typeof teacherAttendances,
    { subSchoolId, from, to }: AttendanceSummaryQueryDto,
  ) {
    const month = sql<string>`to_char(${table.date}, 'YYYY-MM')`;
    return db
      .select({ month, status: table.status, count: sql<number>`count(*)::int` })
      .from(table)
      .where(and(eq(table.subSchoolId, subSchoolId), between(table.date, from, to)))
      .groupBy(month, table.status);
  }

  async summarize(query: AttendanceSummaryQueryDto): Promise<AttendanceSummary> {
    const [studentRows, teacherRows] = await Promise.all([
      this.countByMonth(studentAttendances, query),
      this.countByMonth(teacherAttendances, query),
    ]);

    const summary: AttendanceSummary = { students: noCounts(), teachers: noCounts(), months: [] };
    const months = new Map<string, AttendanceSummary['months'][number]>();
    for (const [who, rows] of [
      ['students', studentRows],
      ['teachers', teacherRows],
    ] as const) {
      for (const row of rows) {
        const month = months.get(row.month) ?? {
          month: row.month,
          students: noCounts(),
          teachers: noCounts(),
        };
        months.set(row.month, month);
        const status = row.status.toLowerCase() as keyof AttendanceCounts;
        month[who][status] += row.count;
        summary[who][status] += row.count;
      }
    }
    summary.months = [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
    return summary;
  }
}
