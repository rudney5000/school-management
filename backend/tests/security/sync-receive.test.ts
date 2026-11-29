import request from 'supertest';
import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { grades, studentAttendances } from '@/db/schema';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import {
  createAcademicPeriod,
  createAdminIn,
  createClass,
  createCourse,
  createStudent,
  createTenant,
} from '../setup/factories';

const app = createApp();
const servers = new SchoolServersService();

/** A campus with a grade, and its server activated. */
async function campus() {
  const tenant = await createTenant();
  const subSchoolId = tenant.subSchoolId;
  const { user } = await createAdminIn(subSchoolId);
  const student = await createStudent(subSchoolId);
  const klass = await createClass(subSchoolId);
  const course = await createCourse(subSchoolId);
  const period = await createAcademicPeriod(subSchoolId);
  const [grade] = await db
    .insert(grades)
    .values({
      subSchoolId,
      studentId: student.id,
      courseId: course.id,
      classId: klass.id,
      academicPeriodId: period.id,
      gradeType: 'homework',
      score: '14',
    })
    .returning();
  const { code } = await servers.generateCode(subSchoolId, user.id);
  const { token, serverId } = await servers.activate({ code });
  return { subSchoolId, user, student, klass, course, period, grade, token, serverId };
}

/** A row as the school's outbox records it: to_jsonb, under its column names. */
async function rowOf(table: 'grades' | 'student_attendances', id: string) {
  const [{ row }] = await db.execute<{ row: Record<string, unknown> }>(
    sql`SELECT to_jsonb(t) AS row FROM ${sql.identifier(table)} t WHERE id = ${id}`,
  );
  return row;
}

const entry = (seq: number, row: Record<string, unknown>, op = 'upsert', table = 'grades') => ({
  seq,
  table,
  rowId: row.id as string,
  op,
  row,
  version: (row.version as number) ?? 1,
});

const push = (token: string, entries: unknown[]) =>
  request(app)
    .post('/api/school-servers/sync')
    .set('Authorization', `Server ${token}`)
    .send({ entries });

const gradeById = async (id: string) =>
  (await db.select().from(grades).where(eq(grades.id, id)))[0];

describe('the cloud receiving a school server’s changes (ADR-012)', () => {
  let c: Awaited<ReturnType<typeof campus>>;

  beforeEach(async () => {
    c = await campus();
  });

  it("applies a change with the school's version, and says where to resume", async () => {
    const row = { ...(await rowOf('grades', c.grade.id)), score: 17, version: 4 };

    const response = await push(c.token, [entry(1, row)]).expect(200);

    expect(response.body.data).toEqual({ acknowledgedSeq: 1 });
    const stored = await gradeById(c.grade.id);
    expect(stored.score).toBe('17.00');
    // Kept as the school gave it, not raised again by the cloud's trigger.
    expect(stored.version).toBe(4);
    const cursor = await request(app)
      .get('/api/school-servers/sync/cursor')
      .set('Authorization', `Server ${c.token}`)
      .expect(200);
    expect(cursor.body.data).toEqual({ acknowledgedSeq: 1 });
  });

  it('creates a row made at the school, and removes one removed there', async () => {
    const row = await rowOf('grades', c.grade.id);
    await db.delete(grades).where(eq(grades.id, c.grade.id));

    await push(c.token, [entry(1, row)]).expect(200);
    expect(await gradeById(c.grade.id)).toBeDefined();

    await push(c.token, [entry(2, row, 'delete')]).expect(200);
    expect(await gradeById(c.grade.id)).toBeUndefined();
  });

  it('applies a batch sent again to the same rows', async () => {
    const batch = [entry(1, { ...(await rowOf('grades', c.grade.id)), score: 17 })];
    await push(c.token, batch).expect(200);

    const again = await push(c.token, batch).expect(200);

    expect(again.body.data).toEqual({ acknowledgedSeq: 1 });
    expect((await gradeById(c.grade.id)).score).toBe('17.00');
    expect(await db.select().from(grades)).toHaveLength(1);
  });

  it('applies a change numbered below one already received', async () => {
    const row = await rowOf('grades', c.grade.id);
    await push(c.token, [entry(5, { ...row, score: 15 })]).expect(200);

    // Numbered 3 at the school, but its transaction ended after number 5's.
    const response = await push(c.token, [entry(3, { ...row, comment: 'rattrapage' })]).expect(200);

    expect(response.body.data).toEqual({ acknowledgedSeq: 5 });
    expect((await gradeById(c.grade.id)).comment).toBe('rattrapage');
  });

  it('takes a full batch, beyond the usual 100 kB limit', async () => {
    const [attendance] = await db
      .insert(studentAttendances)
      .values({
        subSchoolId: c.subSchoolId,
        studentId: c.student.id,
        date: '2026-11-02',
        status: 'PRESENT',
      })
      .returning();
    const row = await rowOf('student_attendances', attendance.id);
    const note = 'x'.repeat(250);
    const entries = Array.from({ length: 500 }, (_, i) =>
      entry(i + 1, { ...row, note, version: i + 1 }, 'upsert', 'student_attendances'),
    );
    expect(JSON.stringify({ entries }).length).toBeGreaterThan(100 * 1024);

    const response = await push(c.token, entries).expect(200);

    expect(response.body.data).toEqual({ acknowledgedSeq: 500 });
    const [stored] = await db
      .select()
      .from(studentAttendances)
      .where(eq(studentAttendances.id, attendance.id));
    expect(stored.version).toBe(500);
  });

  describe('refuses, and applies nothing of the batch', () => {
    it("a row of another campus, or one already the cloud's under another campus", async () => {
      const other = await campus();
      const ours = { ...(await rowOf('grades', c.grade.id)), score: 19 };
      const foreign = await rowOf('grades', other.grade.id);

      await push(c.token, [entry(1, ours), entry(2, foreign)]).expect(403);
      // Their grade, relabelled as ours.
      await push(c.token, [entry(1, { ...foreign, sub_school_id: c.subSchoolId })]).expect(403);

      expect((await gradeById(c.grade.id)).score).toBe('14.00');
      expect((await gradeById(other.grade.id)).subSchoolId).toBe(other.subSchoolId);
      const cursor = await request(app)
        .get('/api/school-servers/sync/cursor')
        .set('Authorization', `Server ${c.token}`);
      expect(cursor.body.data).toEqual({ acknowledgedSeq: 0 });
    });

    it("a row pointing to another campus's student", async () => {
      const other = await campus();
      const row = { ...(await rowOf('grades', c.grade.id)), student_id: other.student.id };

      const response = await push(c.token, [entry(1, row)]).expect(403);

      expect(response.body.error.message).toContain('student_id');
      expect((await gradeById(c.grade.id)).studentId).toBe(c.student.id);
    });

    it('a malformed batch, and a revoked server', async () => {
      const row = await rowOf('grades', c.grade.id);

      await push(c.token, [entry(2, row), entry(1, row)]).expect(400);
      await push(c.token, [entry(1, row, 'upsert', 'payments')]).expect(400);
      await push(c.token, [{ ...entry(1, row), rowId: c.student.id }]).expect(403);

      await servers.revoke(c.subSchoolId, c.user.id);
      await push(c.token, [entry(1, row)]).expect(401);
    });
  });
});
