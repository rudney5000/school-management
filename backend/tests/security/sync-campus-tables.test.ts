import request from 'supertest';
import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import {
  conversationMembers,
  conversations,
  enrollments,
  examResults,
  exams,
  grades,
  parentStudents,
  syncOutbox,
  syncSettings,
  teachers,
  teacherSchools,
  users,
} from '@/db/schema';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import {
  createAcademicPeriod,
  createAdminIn,
  createClass,
  createCourse,
  createEnrollment,
  createParent,
  createStudent,
  createTeacherIn,
  createTenant,
  createUser,
  createWorker,
  linkParentToStudent,
} from '../setup/factories';

const app = createApp();
const servers = new SchoolServersService();

async function campus() {
  const tenant = await createTenant();
  const subSchoolId = tenant.subSchoolId;
  const { user: admin, worker } = await createAdminIn(subSchoolId);
  const student = await createStudent(subSchoolId);
  const klass = await createClass(subSchoolId);
  const course = await createCourse(subSchoolId);
  const period = await createAcademicPeriod(subSchoolId);
  const { code } = await servers.generateCode(subSchoolId, admin.id);
  const { token } = await servers.activate({ code });
  return { subSchoolId, admin, worker, student, klass, course, period, token };
}

/**
 * What is made "at the school" in these tests is made on this one database,
 * which the cloud now refuses to write for a campus with a server: the marker of
 * a school's own database lets the fixtures through.
 */
const asSchool = () => db.insert(syncSettings).values({ key: 'outbox', value: 'on' });

/** Rows as the school's outbox records them: to_jsonb, under their column names. */
async function rowsOf(table: string, where: ReturnType<typeof sql>) {
  const found = await db.execute<{ row: Record<string, unknown> }>(
    sql`SELECT to_jsonb(t) AS row FROM ${sql.identifier(table)} t WHERE ${where}`,
  );
  return found.map((r) => r.row);
}

let seq = 0;
const entry = (table: string, row: Record<string, unknown>, op = 'upsert') => ({
  seq: (seq += 1),
  table,
  rowId: (row.id as string | undefined) ?? null,
  op,
  row,
  version: (row.version as number | undefined) ?? 1,
});

const push = (token: string, entries: unknown[]) =>
  request(app)
    .post('/api/school-servers/sync')
    .set('Authorization', `Server ${token}`)
    .send({ entries });

describe("the campus's other tables in sync (ADR-011, family 1)", () => {
  let c: Awaited<ReturnType<typeof campus>>;

  beforeEach(async () => {
    c = await campus();
  });

  it('fills the outbox for every table of the campus, keyed rows included', async () => {
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });

    const student = await createStudent(c.subSchoolId);
    const parent = await createParent(c.subSchoolId);
    await linkParentToStudent(parent.id, student.id);
    await createEnrollment(student.id, c.klass.id);

    const entries = await db.select().from(syncOutbox);
    expect(entries.map((e) => e.tableName).sort()).toEqual(
      ['enrollments', 'parent_students', 'parents', 'students'].sort(),
    );
    // Keyed by its two columns: no row_id, the row carries the key.
    const link = entries.find((e) => e.tableName === 'parent_students')!;
    expect(link.rowId).toBeNull();
    expect(link.row).toMatchObject({ parent_id: parent.id, student_id: student.id });
  });

  it('takes an exam made at the school with its results and grades, in one batch', async () => {
    await asSchool();
    const [exam] = await db
      .insert(exams)
      .values({
        title: 'Composition',
        courseId: c.course.id,
        classId: c.klass.id,
        subSchoolId: c.subSchoolId,
        academicPeriodId: c.period.id,
        examDate: new Date('2026-12-01'),
      })
      .returning();
    const [result] = await db
      .insert(examResults)
      .values({ examId: exam.id, studentId: c.student.id, score: '13' })
      .returning();
    const [grade] = await db
      .insert(grades)
      .values({
        subSchoolId: c.subSchoolId,
        studentId: c.student.id,
        courseId: c.course.id,
        classId: c.klass.id,
        academicPeriodId: c.period.id,
        examId: exam.id,
        gradeType: 'exam',
        score: '13',
      })
      .returning();
    const batch = [
      entry('exams', (await rowsOf('exams', sql`id = ${exam.id}`))[0]),
      entry('exam_results', (await rowsOf('exam_results', sql`id = ${result.id}`))[0]),
      entry('grades', (await rowsOf('grades', sql`id = ${grade.id}`))[0]),
    ];
    // As if they only existed at the school until now.
    await db.delete(grades);
    await db.delete(examResults);
    await db.delete(exams);

    await push(c.token, batch).expect(200);

    expect(await db.select().from(exams)).toHaveLength(1);
    expect(await db.select().from(examResults)).toHaveLength(1);
    expect((await db.select().from(grades))[0].examId).toBe(exam.id);
  });

  it('refuses a grade whose exam the cloud never got, as a refusal, not an outage', async () => {
    const [row] = await rowsOf('grades', sql`false`);
    expect(row).toBeUndefined();
    const grade = {
      id: crypto.randomUUID(),
      sub_school_id: c.subSchoolId,
      student_id: c.student.id,
      course_id: c.course.id,
      class_id: c.klass.id,
      academic_period_id: c.period.id,
      exam_id: crypto.randomUUID(),
      grade_type: 'exam',
      score: 12,
      max_score: 20,
      coefficient: 1,
      version: 1,
    };

    const response = await push(c.token, [entry('grades', grade)]).expect(409);

    expect(response.body.error.code).toBe('CONFLICT');
    expect(await db.select().from(grades)).toEqual([]);
  });

  it("takes a new student, their family and the parent's account", async () => {
    await asSchool();
    const student = await createStudent(c.subSchoolId);
    const parent = await createParent(c.subSchoolId);
    await linkParentToStudent(parent.id, student.id);
    const account = await createUser('parent', { parentId: parent.id });
    const batch = [
      entry('students', (await rowsOf('students', sql`id = ${student.id}`))[0]),
      entry('parents', (await rowsOf('parents', sql`id = ${parent.id}`))[0]),
      entry(
        'parent_students',
        (await rowsOf('parent_students', sql`student_id = ${student.id}`))[0],
      ),
      entry('users', (await rowsOf('users', sql`id = ${account.id}`))[0]),
    ];
    await db.delete(users).where(eq(users.id, account.id));
    await db.delete(parentStudents);

    await push(c.token, batch).expect(200);

    expect(await db.select().from(parentStudents)).toHaveLength(1);
    const [stored] = await db.select().from(users).where(eq(users.id, account.id));
    expect(stored.password).toBe(account.password);

    // The link removed at the school, by its two-column key.
    await push(c.token, [entry('parent_students', batch[2].row, 'delete')]).expect(200);
    expect(await db.select().from(parentStudents)).toEqual([]);
  });

  it("joins a parent sent by the school to their child's class chats, once", async () => {
    await asSchool();
    // The chat is cloud-only (ADR-011): the school's server made none for them.
    const student = await createStudent(c.subSchoolId);
    await createEnrollment(student.id, c.klass.id);
    const parent = await createParent(c.subSchoolId);
    await linkParentToStudent(parent.id, student.id);
    const account = await createUser('parent', { parentId: parent.id });
    const batch = [
      entry('parents', (await rowsOf('parents', sql`id = ${parent.id}`))[0]),
      entry(
        'parent_students',
        (await rowsOf('parent_students', sql`student_id = ${student.id}`))[0],
      ),
      entry('users', (await rowsOf('users', sql`id = ${account.id}`))[0]),
    ];

    await push(c.token, batch).expect(200);
    await push(c.token, batch).expect(200);

    const chats = await db
      .select({ type: conversations.type, classId: conversations.classId })
      .from(conversationMembers)
      .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
      .where(eq(conversationMembers.userId, account.id));
    expect(chats).toEqual(
      expect.arrayContaining([
        { type: 'announcement', classId: null },
        { type: 'parent_group', classId: c.klass.id },
      ]),
    );
    expect(chats).toHaveLength(2);
  });

  it('takes a teacher made at the school along with their place at the campus', async () => {
    await asSchool();
    const { teacher } = await createTeacherIn(c.subSchoolId);
    const batch = [
      entry('teachers', (await rowsOf('teachers', sql`id = ${teacher.id}`))[0]),
      entry(
        'teacher_schools',
        (await rowsOf('teacher_schools', sql`teacher_id = ${teacher.id}`))[0],
      ),
    ];
    // Made at the school: the cloud has neither the teacher nor their place yet
    // (removing the teacher removes their place and account too).
    await db.delete(teachers).where(eq(teachers.id, teacher.id));

    await push(c.token, batch).expect(200);

    expect(await db.select().from(teacherSchools)).toHaveLength(1);
  });

  describe('refuses, and applies nothing of the batch', () => {
    it("enrolling another campus's student", async () => {
      await asSchool();
      const other = await campus();
      const enrollment = await createEnrollment(other.student.id, c.klass.id);
      const [row] = await rowsOf('enrollments', sql`id = ${enrollment.id}`);
      await db.delete(enrollments).where(eq(enrollments.id, enrollment.id));

      await push(c.token, [entry('enrollments', row)]).expect(403);

      expect(await db.select().from(enrollments)).toEqual([]);
    });

    it('a super-admin, even tied to the campus, and another campus’s account', async () => {
      await asSchool();
      const worker = await createWorker(c.subSchoolId);
      const superAdmin = await createUser('super_admin', { workerId: worker.id });
      const [superRow] = await rowsOf('users', sql`id = ${superAdmin.id}`);
      await db.delete(users).where(eq(users.id, superAdmin.id));

      await push(c.token, [entry('users', superRow)]).expect(403);
      expect(await db.select().from(users).where(eq(users.id, superAdmin.id))).toEqual([]);

      // Another school's admin, taken over with our worker and a new password.
      const other = await campus();
      const [theirs] = await rowsOf('users', sql`id = ${other.admin.id}`);
      await push(c.token, [
        entry('users', { ...theirs, worker_id: c.worker.id, password: 'x' }),
      ]).expect(403);
      const [still] = await db.select().from(users).where(eq(users.id, other.admin.id));
      expect(still.workerId).toBe(other.worker.id);
    });

    it('a teacher with no place at the campus', async () => {
      await asSchool();
      const other = await campus();
      const { teacher } = await createTeacherIn(other.subSchoolId);
      const [row] = await rowsOf('teachers', sql`id = ${teacher.id}`);

      await push(c.token, [entry('teachers', { ...row, first_name: 'Volé' })]).expect(403);

      const [stored] = await db.select().from(teachers).where(eq(teachers.id, teacher.id));
      expect(stored.firstName).not.toBe('Volé');
    });
  });
});
