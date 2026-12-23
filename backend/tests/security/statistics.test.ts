import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import {
  academicPeriods,
  classes,
  classFees,
  enrollments,
  grades,
  payments,
  studentAttendances,
  students,
  teacherAttendances,
  teacherSchools,
  teachers,
} from '@/db/schema';
import { schoolYearOf } from '@/shared/utils/school-year';
import { bearer } from '../setup/auth';
import { classWithGrades } from '../setup/documents';
import {
  createClass,
  createStudent,
  createTeacherIn,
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

  describe('results', () => {
    const YEAR = '2025-2026';
    let data: Awaited<ReturnType<typeof classWithGrades>>;

    const results = async (query = `?year=${YEAR}`) =>
      (
        await request(app)
          .get(`/api/statistics/results${query}`)
          .set('Authorization', director)
          .expect(200)
      ).body.data;

    beforeEach(async () => {
      // The period of this class is in 2025-2026, and its three students are graded 75, 50 and 75.
      data = await classWithGrades(tenant);
      await db
        .update(enrollments)
        .set({ schoolYear: YEAR })
        .where(eq(enrollments.classId, data.klass.id));
    });

    it('gives the average and who reached the pass mark, at the mark included', async () => {
      const body = await results();

      expect(body.schoolYear).toBe(YEAR);
      expect(body.scale).toEqual({ display: 'percent', passPercent: 50 });
      expect(body.byClass).toEqual([
        {
          classId: data.klass.id,
          name: data.klass.name,
          students: 3,
          graded: 3,
          passed: 3,
          failed: 0,
          averagePercent: 66.7,
          passRate: 100,
        },
      ]);
      expect(body.totals).toMatchObject({ students: 3, graded: 3, passed: 3, passRate: 100 });
    });

    it('counts a student under the pass mark as failed', async () => {
      // A fourth student, graded 25 %: the period is opened again, as a closed one refuses grades.
      await db
        .update(academicPeriods)
        .set({ closedAt: null })
        .where(eq(academicPeriods.id, data.period.id));
      const weak = await enroll(tenant.subSchoolId, data.klass.id, { schoolYear: YEAR });
      const model = await db
        .select()
        .from(grades)
        .where(eq(grades.studentId, data.students[0]!.id));
      await db.insert(grades).values(
        model.map((grade) => ({
          studentId: weak.id,
          courseId: grade.courseId,
          classId: grade.classId,
          academicPeriodId: grade.academicPeriodId,
          subSchoolId: grade.subSchoolId,
          gradeType: grade.gradeType,
          score: String(Number(grade.maxScore) / 4),
          maxScore: grade.maxScore,
          coefficient: grade.coefficient,
        })),
      );

      const body = await results();

      expect(body.byClass[0]).toMatchObject({
        students: 4,
        graded: 4,
        passed: 3,
        failed: 1,
        averagePercent: 56.3,
        passRate: 75,
      });
    });

    it('counts a student without a full year among the enrolled, not among the graded', async () => {
      await enroll(tenant.subSchoolId, data.klass.id, { schoolYear: YEAR });

      const body = await results();

      expect(body.byClass[0]).toMatchObject({
        students: 4,
        graded: 3,
        passed: 3,
        averagePercent: 66.7,
        passRate: 100,
      });
    });

    it('shows no result for a year nobody was graded in', async () => {
      const body = await results('?year=2024-2025');

      expect(body.byClass[0]).toMatchObject({
        students: 0,
        graded: 0,
        failed: 0,
        averagePercent: null,
        passRate: null,
      });
      expect(body.totals.averagePercent).toBeNull();
    });

    it('groups the classes by level', async () => {
      await db.update(classes).set({ gradeLevel: '6ème' }).where(eq(classes.id, data.klass.id));
      const other = await createClass(tenant.subSchoolId);
      await db.update(classes).set({ gradeLevel: '6ème' }).where(eq(classes.id, other.id));

      const body = await results();

      expect(body.byLevel).toEqual([
        {
          gradeLevel: '6ème',
          classes: 2,
          students: 3,
          graded: 3,
          passed: 3,
          failed: 0,
          averagePercent: 66.7,
          passRate: 100,
        },
      ]);
    });

    it('never counts the classes of another school', async () => {
      const other = await createTenant();
      const theirs = await createClass(other.subSchoolId);
      await enroll(other.subSchoolId, theirs.id, { schoolYear: YEAR });

      const body = await results();

      expect(body.byClass.map((row: { classId: string }) => row.classId)).toEqual([data.klass.id]);
      expect(body.totals.students).toBe(3);
    });

    it('sends the results as a spreadsheet named after the year', async () => {
      const res = await request(app)
        .get(`/api/statistics/results/export?year=${YEAR}&locale=en`)
        .set('Authorization', director)
        .buffer(true)
        .parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);

      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toContain('resultats-2025-2026.xlsx');
      expect(res.body.subarray(0, 2).toString()).toBe('PK');
      expect(new TextDecoder('latin1').decode(res.body)).toContain('xl/worksheets/sheet2.xml');
    });

    it('keeps the export for the administration', async () => {
      await request(app)
        .get('/api/statistics/results/export')
        .set('Authorization', await tokenFor(tenant, 'teacher'))
        .expect(403);
      await request(app)
        .get('/api/statistics/results/export?locale=xx')
        .set('Authorization', director)
        .expect(400);
    });

    it('is for the administration only, and refuses a malformed year', async () => {
      for (const role of ['secretary', 'teacher', 'parent', 'student'] as const) {
        await request(app)
          .get('/api/statistics/results')
          .set('Authorization', await tokenFor(tenant, role))
          .expect(403);
      }
      await request(app).get('/api/statistics/results').expect(401);
      await request(app)
        .get('/api/statistics/results?year=2026')
        .set('Authorization', director)
        .expect(400);
    });
  });

  describe('teachers', () => {
    const YEAR = '2025-2026';
    const teachersOf = async (query = `?year=${YEAR}`) =>
      (
        await request(app)
          .get(`/api/statistics/teachers${query}`)
          .set('Authorization', director)
          .expect(200)
      ).body.data;
    const present = (teacherId: string, date: string, status: 'PRESENT' | 'ABSENT' | 'LATE') =>
      db.insert(teacherAttendances).values({
        subSchoolId: tenant.subSchoolId,
        teacherId,
        date,
        status,
      });

    it('counts the active teachers by gender and by contract, with their hours', async () => {
      const a = await createTeacherIn(tenant.subSchoolId);
      const b = await createTeacherIn(tenant.subSchoolId);
      const c = await createTeacherIn(tenant.subSchoolId);
      await db
        .update(teachers)
        .set({ gender: 'male', yearsOfExperience: 10 })
        .where(eq(teachers.id, b.teacher.id));
      await db.update(teachers).set({ yearsOfExperience: 5 }).where(eq(teachers.id, a.teacher.id));
      await db
        .update(teacherSchools)
        .set({ contractType: 'permanent', weeklyHours: 20 })
        .where(eq(teacherSchools.teacherId, a.teacher.id));
      await db
        .update(teacherSchools)
        .set({ contractType: 'permanent', weeklyHours: 10 })
        .where(eq(teacherSchools.teacherId, b.teacher.id));
      await db
        .update(teacherSchools)
        .set({ contractType: 'part_time' })
        .where(eq(teacherSchools.teacherId, c.teacher.id));

      const data = await teachersOf();

      expect(data.totals).toMatchObject({ male: 1, female: 2, total: 3, weeklyHours: 30 });
      expect(data.totals.averageExperience).toBe(5);
      const contract = (type: string | null) =>
        data.byContract.find((row: { contractType: string | null }) => row.contractType === type);
      expect(contract('permanent')).toMatchObject({ male: 1, female: 1, total: 2 });
      expect(contract('part_time')).toMatchObject({ male: 0, female: 1, total: 1 });
      expect(data.teachers).toHaveLength(3);
    });

    it('leaves out the inactive teachers and those of another school', async () => {
      const kept = await createTeacherIn(tenant.subSchoolId);
      const gone = await createTeacherIn(tenant.subSchoolId);
      await db
        .update(teacherSchools)
        .set({ isActive: false })
        .where(eq(teacherSchools.teacherId, gone.teacher.id));
      const other = await createTenant();
      await createTeacherIn(other.subSchoolId);

      const data = await teachersOf();

      expect(data.teachers.map((row: { teacherId: string }) => row.teacherId)).toEqual([
        kept.teacher.id,
      ]);
      expect(data.totals.total).toBe(1);
    });

    it('counts the attendance of each teacher inside the school year only', async () => {
      const a = await createTeacherIn(tenant.subSchoolId);
      await present(a.teacher.id, '2025-09-01', 'PRESENT');
      await present(a.teacher.id, '2025-09-02', 'LATE');
      await present(a.teacher.id, '2025-09-03', 'ABSENT');
      await present(a.teacher.id, '2025-09-04', 'PRESENT');
      await present(a.teacher.id, '2026-09-01', 'ABSENT');

      const data = await teachersOf();

      expect(data.teachers[0].attendance).toMatchObject({
        present: 2,
        late: 1,
        absent: 1,
        total: 4,
        presenceRate: 75,
      });
      expect(data.attendance.total).toBe(4);
    });

    it('downloads the teachers as a spreadsheet', async () => {
      await createTeacherIn(tenant.subSchoolId);

      const res = await request(app)
        .get(`/api/statistics/teachers/export?year=${YEAR}&locale=en`)
        .set('Authorization', director)
        .buffer(true)
        .parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);

      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toContain('enseignants-2025-2026.xlsx');
      expect(res.body.subarray(0, 2).toString()).toBe('PK');
      expect(new TextDecoder('latin1').decode(res.body)).toContain('xl/worksheets/sheet2.xml');
    });

    it('keeps the export for the administration', async () => {
      await request(app)
        .get('/api/statistics/teachers/export')
        .set('Authorization', await tokenFor(tenant, 'teacher'))
        .expect(403);
      await request(app)
        .get('/api/statistics/teachers/export?locale=xx')
        .set('Authorization', director)
        .expect(400);
    });

    it('handles a school without teachers', async () => {
      const data = await teachersOf();

      expect(data.totals).toMatchObject({ total: 0, weeklyHours: 0, averageExperience: null });
      expect(data.byContract).toEqual([]);
      expect(data.teachers).toEqual([]);
    });

    it('is for the administration only, and refuses a malformed year', async () => {
      for (const role of ['secretary', 'teacher', 'parent', 'student'] as const) {
        await request(app)
          .get('/api/statistics/teachers')
          .set('Authorization', await tokenFor(tenant, role))
          .expect(403);
      }
      await request(app).get('/api/statistics/teachers').expect(401);
      await request(app)
        .get('/api/statistics/teachers?year=2026')
        .set('Authorization', director)
        .expect(400);
    });
  });

  describe('fees', () => {
    const YEAR = '2025-2026';
    const feesOf = async (query = `?year=${YEAR}`) =>
      (
        await request(app)
          .get(`/api/statistics/fees${query}`)
          .set('Authorization', director)
          .expect(200)
      ).body.data;
    const price = (classId: string, frequency: 'MONTHLY' | 'YEARLY', amount: string) =>
      db.insert(classFees).values({
        subSchoolId: tenant.subSchoolId,
        classId,
        label: `${frequency} fee`,
        frequency,
        amount,
      });
    const pay = (
      studentId: string,
      amount: string,
      extra: { feeYear?: string; feeMonth?: string; status?: 'PAID' | 'PENDING' } = {},
    ) =>
      db.insert(payments).values({
        studentId,
        amount,
        type: 'TUITION',
        status: extra.status ?? 'PAID',
        feeYear: extra.feeYear ?? null,
        feeMonth: extra.feeMonth ?? null,
      });

    // The campus has set no terms: fees run from September to June, ten months.
    it('adds up what a class owes and what it received, student by student', async () => {
      const klass = await createClass(tenant.subSchoolId);
      await price(klass.id, 'MONTHLY', '100.00');
      await price(klass.id, 'YEARLY', '200.00');
      const a = await enroll(tenant.subSchoolId, klass.id, { schoolYear: YEAR });
      const b = await enroll(tenant.subSchoolId, klass.id, { schoolYear: YEAR });
      await enroll(tenant.subSchoolId, klass.id, { schoolYear: YEAR });
      // 10 x 100 + 200 = 1200 each.
      await pay(a.id, '1200.00', { feeYear: YEAR });
      await pay(b.id, '300.00', { feeMonth: '2025-09' });
      await pay(b.id, '200.00', { feeMonth: '2025-10' });

      const data = await feesOf();

      expect(data.schoolYear).toBe(YEAR);
      expect(data.byClass).toHaveLength(1);
      expect(data.byClass[0]).toMatchObject({
        classId: klass.id,
        students: 3,
        paid: 1,
        partial: 1,
        unpaid: 1,
        due: 3600,
        received: 1700,
        balance: 1900,
        collectionRate: 47.2,
      });
      expect(data.totals).toMatchObject({ students: 3, due: 3600, received: 1700 });
    });

    it('ignores the payments that are not for the year, or not paid', async () => {
      const klass = await createClass(tenant.subSchoolId);
      await price(klass.id, 'YEARLY', '500.00');
      const a = await enroll(tenant.subSchoolId, klass.id, { schoolYear: YEAR });
      await pay(a.id, '100.00', { feeYear: '2024-2025' });
      await pay(a.id, '100.00', { feeMonth: '2024-10' });
      await pay(a.id, '100.00', { feeYear: YEAR, status: 'PENDING' });
      await pay(a.id, '50.00', { feeYear: YEAR });

      const data = await feesOf();

      expect(data.totals).toMatchObject({ due: 500, received: 50, unpaid: 0, partial: 1 });
    });

    it('leaves out the classes without fee lines and the students of other years', async () => {
      const priced = await createClass(tenant.subSchoolId);
      const free = await createClass(tenant.subSchoolId);
      await price(priced.id, 'YEARLY', '100.00');
      await enroll(tenant.subSchoolId, priced.id, { schoolYear: '2024-2025' });
      await enroll(tenant.subSchoolId, free.id, { schoolYear: YEAR });
      await enroll(tenant.subSchoolId, priced.id, { schoolYear: YEAR });

      const data = await feesOf();

      expect(data.byClass.map((row: { classId: string }) => row.classId)).toEqual([priced.id]);
      expect(data.totals).toMatchObject({ students: 1, due: 100 });
    });

    it('never counts the classes of another school', async () => {
      const other = await createTenant();
      const theirs = await createClass(other.subSchoolId);
      await db.insert(classFees).values({
        subSchoolId: other.subSchoolId,
        classId: theirs.id,
        label: 'Fees',
        amount: '100.00',
      });
      await enroll(other.subSchoolId, theirs.id, { schoolYear: YEAR });

      const data = await feesOf();

      expect(data.byClass).toEqual([]);
      expect(data.totals).toMatchObject({ students: 0, due: 0, collectionRate: null });
    });

    it('downloads the fees as a spreadsheet', async () => {
      const klass = await createClass(tenant.subSchoolId);
      await price(klass.id, 'YEARLY', '100.00');
      await enroll(tenant.subSchoolId, klass.id, { schoolYear: YEAR });

      const res = await request(app)
        .get(`/api/statistics/fees/export?year=${YEAR}&locale=en`)
        .set('Authorization', director)
        .buffer(true)
        .parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);

      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toContain('frais-2025-2026.xlsx');
      expect(res.body.subarray(0, 2).toString()).toBe('PK');
    });

    it('keeps the export for the administration', async () => {
      await request(app)
        .get('/api/statistics/fees/export')
        .set('Authorization', await tokenFor(tenant, 'teacher'))
        .expect(403);
      await request(app)
        .get('/api/statistics/fees/export?locale=xx')
        .set('Authorization', director)
        .expect(400);
    });

    it('is for the administration only, and refuses a malformed year', async () => {
      for (const role of ['secretary', 'teacher', 'parent', 'student'] as const) {
        await request(app)
          .get('/api/statistics/fees')
          .set('Authorization', await tokenFor(tenant, role))
          .expect(403);
      }
      await request(app).get('/api/statistics/fees').expect(401);
      await request(app)
        .get('/api/statistics/fees?year=2026')
        .set('Authorization', director)
        .expect(400);
    });
  });
});
