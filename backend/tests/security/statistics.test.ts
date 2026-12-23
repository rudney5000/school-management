import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { classes, enrollments, studentAttendances, students } from '@/db/schema';
import { schoolYearOf } from '@/shared/utils/school-year';
import { bearer } from '../setup/auth';
import {
  createClass,
  createStudent,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

type Role = 'admin' | 'director' | 'secretary' | 'teacher' | 'parent' | 'student';

async function tokenFor(tenant: Tenant, role: Role) {
  const user = await createUser(role, {});
  return bearer({
    id: user.id,
    role,
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
}

describe('enrollment statistics', () => {
  let tenant: Tenant;
  let director: string;

  const enroll = async (
    subSchoolId: string,
    classId: string,
    options: {
      gender?: 'male' | 'female';
      status?: 'draft' | 'complete';
      schoolYear?: string;
      archived?: boolean;
    } = {},
  ) => {
    const student = await createStudent(subSchoolId);
    await db
      .update(students)
      .set({ gender: options.gender ?? 'male' })
      .where(eq(students.id, student.id));
    await db.insert(enrollments).values({
      studentId: student.id,
      classId,
      status: options.status ?? 'complete',
      ...(options.schoolYear ? { schoolYear: options.schoolYear } : {}),
      ...(options.archived ? { archivedAt: new Date() } : {}),
    });
    return student;
  };

  const get = (token: string, query = '') =>
    request(app).get(`/api/statistics/enrollment${query}`).set('Authorization', token);

  beforeEach(async () => {
    tenant = await createTenant();
    director = await tokenFor(tenant, 'director');
  });

  it('counts the students of each class by gender, for the current year by default', async () => {
    const sixth = await createClass(tenant.subSchoolId);
    await db.update(classes).set({ gradeLevel: '6ème' }).where(eq(classes.id, sixth.id));
    await enroll(tenant.subSchoolId, sixth.id, { gender: 'male' });
    await enroll(tenant.subSchoolId, sixth.id, { gender: 'female' });
    await enroll(tenant.subSchoolId, sixth.id, { gender: 'female' });

    const { data } = (await get(director).expect(200)).body;

    expect(data.schoolYear).toBe(schoolYearOf(new Date()));
    expect(data.byClass).toEqual([
      { classId: sixth.id, name: sixth.name, male: 1, female: 2, total: 3 },
    ]);
    expect(data.byLevel).toEqual([
      { gradeLevel: '6ème', classes: 1, male: 1, female: 2, total: 3 },
    ]);
    expect(data.totals).toEqual({ male: 1, female: 2, total: 3 });
  });

  it('shows a class nobody joined with zeros', async () => {
    const empty = await createClass(tenant.subSchoolId);

    const { data } = (await get(director).expect(200)).body;

    expect(data.byClass).toEqual([
      { classId: empty.id, name: empty.name, male: 0, female: 0, total: 0 },
    ]);
  });

  it('counts every active enrollment, draft or complete, and leaves out archived ones', async () => {
    const klass = await createClass(tenant.subSchoolId);
    await enroll(tenant.subSchoolId, klass.id);
    await enroll(tenant.subSchoolId, klass.id, { status: 'draft' });
    await enroll(tenant.subSchoolId, klass.id, { archived: true });

    const { data } = (await get(director).expect(200)).body;

    expect(data.totals.total).toBe(2);
  });

  it('counts the year asked for, and only that one', async () => {
    const klass = await createClass(tenant.subSchoolId);
    await enroll(tenant.subSchoolId, klass.id, { schoolYear: '2024-2025' });
    await enroll(tenant.subSchoolId, klass.id, { schoolYear: '2024-2025', gender: 'female' });
    await enroll(tenant.subSchoolId, klass.id);

    const past = (await get(director, '?year=2024-2025').expect(200)).body.data;
    const now = (await get(director).expect(200)).body.data;

    expect(past.schoolYear).toBe('2024-2025');
    expect(past.totals).toEqual({ male: 1, female: 1, total: 2 });
    expect(now.totals.total).toBe(1);
  });

  it('never counts the classes of another school', async () => {
    const mine = await createClass(tenant.subSchoolId);
    await enroll(tenant.subSchoolId, mine.id);
    const other = await createTenant();
    const theirs = await createClass(other.subSchoolId);
    await enroll(other.subSchoolId, theirs.id);
    await enroll(other.subSchoolId, theirs.id);

    const { data } = (await get(director).expect(200)).body;

    expect(data.byClass.map((row: { classId: string }) => row.classId)).toEqual([mine.id]);
    expect(data.totals.total).toBe(1);
  });

  it('refuses a malformed year', async () => {
    await get(director, '?year=2026').expect(400);
    await get(director, '?year=2026-2028').expect(400);
  });

  it('is for the administration only', async () => {
    for (const role of ['secretary', 'teacher', 'parent', 'student'] as const) {
      await get(await tokenFor(tenant, role)).expect(403);
    }
    await get(await tokenFor(tenant, 'admin')).expect(200);
    await request(app).get('/api/statistics/enrollment').expect(401);
  });

  describe('export', () => {
    // An .xlsx is a zip: it opens with the "PK" signature and keeps each sheet name in a part.
    const download = (token: string, query = '') =>
      request(app)
        .get(`/api/statistics/enrollment/export${query}`)
        .set('Authorization', token)
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => done(null, Buffer.concat(chunks)));
        });

    it('sends the headcount as a spreadsheet named after the year', async () => {
      const klass = await createClass(tenant.subSchoolId);
      await enroll(tenant.subSchoolId, klass.id);

      const res = await download(director, '?year=2024-2025').expect(200);

      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toContain('effectifs-2024-2025.xlsx');
      expect(res.body.subarray(0, 2).toString()).toBe('PK');
    });

    it('holds one sheet by level and one by class', async () => {
      const res = await download(director, '?locale=en').expect(200);

      const names = new TextDecoder('latin1').decode(res.body);
      expect(names).toContain('xl/worksheets/sheet1.xml');
      expect(names).toContain('xl/worksheets/sheet2.xml');
    });

    it('is for the administration only', async () => {
      await download(await tokenFor(tenant, 'teacher')).expect(403);
      await download(director, '?locale=xx').expect(400);
    });
  });

  describe('attendance', () => {
    type Status = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
    const YEAR = '2025-2026';

    const record = (
      studentId: string,
      date: string,
      status: Status,
      extra: { subSchoolId?: string; classId?: string | null } = {},
    ) =>
      db.insert(studentAttendances).values({
        subSchoolId: extra.subSchoolId ?? tenant.subSchoolId,
        studentId,
        classId: extra.classId ?? null,
        date,
        status,
      });
    const attendance = async (query = `?year=${YEAR}`) =>
      (
        await request(app)
          .get(`/api/statistics/attendance${query}`)
          .set('Authorization', director)
          .expect(200)
      ).body.data;

    it('counts the records of each class by status, and the rate of presence', async () => {
      const klass = await createClass(tenant.subSchoolId);
      const a = await enroll(tenant.subSchoolId, klass.id, { schoolYear: YEAR });
      const b = await enroll(tenant.subSchoolId, klass.id, { schoolYear: YEAR });
      await record(a.id, '2025-09-01', 'PRESENT');
      await record(a.id, '2025-09-02', 'PRESENT');
      await record(a.id, '2025-09-03', 'LATE');
      await record(b.id, '2025-09-01', 'ABSENT');
      await record(b.id, '2025-10-01', 'EXCUSED');

      const data = await attendance();

      expect(data.schoolYear).toBe(YEAR);
      expect([data.from, data.to]).toEqual(['2025-08-01', '2026-07-31']);
      expect(data.byClass).toEqual([
        {
          classId: klass.id,
          name: klass.name,
          gradeLevel: null,
          present: 2,
          absent: 1,
          late: 1,
          excused: 1,
          total: 5,
          presenceRate: 60,
        },
      ]);
      expect(data.totals).toMatchObject({ total: 5, presenceRate: 60 });
      expect(data.byMonth.map((m: { month: string; total: number }) => [m.month, m.total])).toEqual(
        [
          ['2025-09', 4],
          ['2025-10', 1],
        ],
      );
    });

    it('shows a class with no record with zeros and no rate', async () => {
      const klass = await createClass(tenant.subSchoolId);

      const data = await attendance();

      expect(data.byClass).toEqual([
        {
          classId: klass.id,
          name: klass.name,
          gradeLevel: null,
          present: 0,
          absent: 0,
          late: 0,
          excused: 0,
          total: 0,
          presenceRate: null,
        },
      ]);
      expect(data.totals.presenceRate).toBeNull();
      expect(data.byMonth).toEqual([]);
    });

    it('reads the school year from August to July, nothing outside it', async () => {
      const klass = await createClass(tenant.subSchoolId);
      const student = await enroll(tenant.subSchoolId, klass.id, { schoolYear: YEAR });
      await record(student.id, '2025-07-31', 'ABSENT');
      await record(student.id, '2025-08-01', 'PRESENT');
      await record(student.id, '2026-07-31', 'PRESENT');
      await record(student.id, '2026-08-01', 'ABSENT');

      const data = await attendance();

      expect(data.totals).toMatchObject({ present: 2, absent: 0, total: 2, presenceRate: 100 });
    });

    it('puts a student in the class they had that year, not the one a record names', async () => {
      const before = await createClass(tenant.subSchoolId);
      const after = await createClass(tenant.subSchoolId);
      const student = await enroll(tenant.subSchoolId, before.id, { schoolYear: '2024-2025' });
      await db.insert(enrollments).values({
        studentId: student.id,
        classId: after.id,
        schoolYear: YEAR,
      });
      await record(student.id, '2024-10-01', 'ABSENT', { classId: after.id });
      await record(student.id, '2025-10-01', 'ABSENT', { classId: before.id });

      const last = await attendance('?year=2024-2025');
      const current = await attendance();

      const totalOf = (data: { byClass: { classId: string; total: number }[] }, id: string) =>
        data.byClass.find((row) => row.classId === id)!.total;
      expect(totalOf(last, before.id)).toBe(1);
      expect(totalOf(last, after.id)).toBe(0);
      expect(totalOf(current, after.id)).toBe(1);
      expect(totalOf(current, before.id)).toBe(0);
    });

    it('never counts the records or the classes of another school', async () => {
      const mine = await createClass(tenant.subSchoolId);
      const me = await enroll(tenant.subSchoolId, mine.id, { schoolYear: YEAR });
      await record(me.id, '2025-09-01', 'PRESENT');
      const other = await createTenant();
      const theirs = await createClass(other.subSchoolId);
      const them = await enroll(other.subSchoolId, theirs.id, { schoolYear: YEAR });
      await record(them.id, '2025-09-01', 'ABSENT', { subSchoolId: other.subSchoolId });

      const data = await attendance();

      expect(data.byClass.map((row: { classId: string }) => row.classId)).toEqual([mine.id]);
      expect(data.totals).toMatchObject({ present: 1, absent: 0, total: 1 });
    });

    it('sends the attendance as a spreadsheet named after the year', async () => {
      const klass = await createClass(tenant.subSchoolId);
      const student = await enroll(tenant.subSchoolId, klass.id, { schoolYear: YEAR });
      await record(student.id, '2025-09-01', 'PRESENT');

      const res = await request(app)
        .get(`/api/statistics/attendance/export?year=${YEAR}&locale=en`)
        .set('Authorization', director)
        .buffer(true)
        .parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);

      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toContain('presences-2025-2026.xlsx');
      expect(res.body.subarray(0, 2).toString()).toBe('PK');
      expect(new TextDecoder('latin1').decode(res.body)).toContain('xl/worksheets/sheet2.xml');
    });

    it('keeps the export for the administration', async () => {
      await request(app)
        .get('/api/statistics/attendance/export')
        .set('Authorization', await tokenFor(tenant, 'teacher'))
        .expect(403);
      await request(app)
        .get('/api/statistics/attendance/export?locale=xx')
        .set('Authorization', director)
        .expect(400);
    });

    it('is for the administration only, and refuses a malformed year', async () => {
      for (const role of ['secretary', 'teacher', 'parent', 'student'] as const) {
        await request(app)
          .get('/api/statistics/attendance')
          .set('Authorization', await tokenFor(tenant, role))
          .expect(403);
      }
      await request(app).get('/api/statistics/attendance').expect(401);
      await request(app)
        .get('/api/statistics/attendance?year=2026')
        .set('Authorization', director)
        .expect(400);
    });
  });
});
