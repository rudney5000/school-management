import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { enrollments, studentAttendances, subSchools } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { schoolYearOf } from '@/shared/utils/school-year';
import { bearer } from '../setup/auth';
import { xlsxContent } from '../setup/xlsx';
import {
  createClass,
  createEnrollment,
  createStudent,
  createSubSchool,
  createTeacherIn,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

const NOW = schoolYearOf(new Date());

type Role = 'admin' | 'director' | 'secretary' | 'teacher' | 'student' | 'parent';

type Campus = {
  id: string;
  name: string;
  code: string;
  students: number;
  classes: number;
  teachers: number;
  presenceRate: number | null;
  averagePercent: number | null;
  passRate: number | null;
  fees: { currency: string; due: number; received: number; balance: number };
};

type Overview = {
  school: { id: string; name: string };
  schoolYear: string;
  campuses: Campus[];
  totals: {
    campuses: number;
    students: number;
    classes: number;
    teachers: number;
    presenceRate: number | null;
    fees: { currency: string; due: number; received: number; balance: number }[];
  };
};

describe('the overview of a group of campuses', () => {
  let tenant: Tenant;
  let second: string;
  let admin: string;

  const session = async (role: Role, t: Tenant = tenant, subSchoolId = t.subSchoolId) =>
    bearer({ id: (await createUser(role)).id, role, schoolId: t.schoolId, subSchoolId });
  const overview = (token: string, query = '') =>
    request(app).get(`/api/group/overview${query}`).set('Authorization', token);
  const read = async (query = '') =>
    (await overview(admin, query).expect(200)).body.data as Overview;
  const campus = (data: Overview, id: string) => data.campuses.find((c) => c.id === id)!;

  /** `count` students of the campus, enrolled in a new class of it this school year. */
  const enrolled = async (subSchoolId: string, count: number) => {
    const klass = await createClass(subSchoolId);
    const students = [];
    for (let i = 0; i < count; i += 1) {
      const student = await createStudent(subSchoolId);
      await createEnrollment(student.id, klass.id);
      students.push(student);
    }
    return { klass, students };
  };

  beforeEach(async () => {
    tenant = await createTenant();
    second = await createSubSchool(tenant.schoolId);
    admin = await session('admin');
  });

  describe('who reads it', () => {
    it('is for the administrator of the group', async () => {
      await overview(admin).expect(200);
    });

    it('is not for the director of a campus, the secretary, teachers, students and parents', async () => {
      for (const role of ['director', 'secretary', 'teacher', 'student', 'parent'] as const) {
        await overview(await session(role)).expect(403);
      }
    });

    it('needs a signed-in account', async () => {
      await request(app).get('/api/group/overview').expect(401);
    });
  });

  describe('what it holds', () => {
    it('lists every campus of the group with its own headcount, classes and teachers', async () => {
      const first = await enrolled(tenant.subSchoolId, 3);
      await enrolled(second, 1);
      await createTeacherIn(tenant.subSchoolId);
      await createTeacherIn(tenant.subSchoolId);
      await createTeacherIn(second);

      const data = await read();

      expect(data.campuses.map((c) => c.id).sort()).toEqual([tenant.subSchoolId, second].sort());
      expect(campus(data, tenant.subSchoolId)).toMatchObject({
        students: 3,
        classes: 1,
        teachers: 2,
      });
      expect(campus(data, second)).toMatchObject({ students: 1, classes: 1, teachers: 1 });
      expect(first.students).toHaveLength(3);
    });

    it('adds the campuses up for the group', async () => {
      await enrolled(tenant.subSchoolId, 3);
      await enrolled(second, 2);
      await createTeacherIn(second);

      const { totals } = await read();

      expect(totals).toMatchObject({ campuses: 2, students: 5, classes: 2, teachers: 1 });
    });

    it('names the group and the school year', async () => {
      const data = await read();
      expect(data.schoolYear).toBe(NOW);
      expect(data.school.id).toBe(tenant.schoolId);
      expect(data.school.name).toBeTruthy();
    });

    it('keeps a campus with nothing in it, at zero and without a rate', async () => {
      const data = await read();

      expect(campus(data, second)).toMatchObject({
        students: 0,
        classes: 0,
        teachers: 0,
        presenceRate: null,
        averagePercent: null,
        passRate: null,
      });
      expect(campus(data, second).fees).toMatchObject({ due: 0, received: 0, balance: 0 });
      expect(data.totals.presenceRate).toBeNull();
    });

    it('reads another school year when asked', async () => {
      const { klass, students } = await enrolled(tenant.subSchoolId, 2);
      await db.insert(enrollments).values({
        studentId: students[0]!.id,
        classId: klass.id,
        schoolYear: '2019-2020',
      });

      expect(campus(await read(), tenant.subSchoolId).students).toBe(2);
      expect(campus(await read('?year=2019-2020'), tenant.subSchoolId).students).toBe(1);
    });

    it('refuses a school year that is not one', async () => {
      await overview(admin, '?year=2020').expect(400);
      await overview(admin, '?year=2020-2023').expect(400);
    });
  });

  describe('the isolation', () => {
    it('leaves out the campuses and the people of another school', async () => {
      const other = await createTenant();
      await enrolled(other.subSchoolId, 4);
      await enrolled(tenant.subSchoolId, 1);

      const data = await read();

      expect(data.campuses.map((c) => c.id)).not.toContain(other.subSchoolId);
      expect(data.totals.students).toBe(1);
      expect(data.totals.campuses).toBe(2);
    });

    it('is not moved by a campus named in the request', async () => {
      const other = await createTenant();
      await enrolled(other.subSchoolId, 4);

      const data = (await overview(admin, `?subSchoolId=${other.subSchoolId}`).expect(200)).body
        .data as Overview;

      expect(data.campuses.map((c) => c.id)).not.toContain(other.subSchoolId);
      expect(data.school.id).toBe(tenant.schoolId);
    });
  });

  describe('attendance and fees', () => {
    it('gives the presence rate of each campus and of the group from all the marks', async () => {
      const a = await enrolled(tenant.subSchoolId, 2);
      const b = await enrolled(second, 1);
      const today = new Date().toLocaleDateString('en-CA');
      const mark = (
        studentId: string,
        classId: string,
        subSchoolId: string,
        status: 'PRESENT' | 'ABSENT',
      ) =>
        db
          .insert(studentAttendances)
          .values({ subSchoolId, studentId, classId, date: today, status });
      // Campus one: 1 present out of 2. Campus two: 1 present out of 1.
      await mark(a.students[0]!.id, a.klass.id, tenant.subSchoolId, 'PRESENT');
      await mark(a.students[1]!.id, a.klass.id, tenant.subSchoolId, 'ABSENT');
      await mark(b.students[0]!.id, b.klass.id, second, 'PRESENT');

      const data = await read();

      expect(campus(data, tenant.subSchoolId).presenceRate).toBe(50);
      expect(campus(data, second).presenceRate).toBe(100);
      // 2 present out of 3 marks, not the mean of 50 and 100.
      expect(data.totals.presenceRate).toBe(66.7);
    });

    it('gives what each campus is owed and has received, and the group by currency', async () => {
      const a = await enrolled(tenant.subSchoolId, 2);
      const b = await enrolled(second, 1);
      const director = await session('director');
      const directorTwo = await session('director', tenant, second);
      const fee = (token: string, classId: string, amount: number) =>
        request(app)
          .post(`/api/fees/classes/${classId}/items`)
          .set('Authorization', token)
          .send({ label: 'Scolarité', amount, frequency: 'YEARLY' })
          .expect(201);
      await fee(director, a.klass.id, 100);
      await fee(directorTwo, b.klass.id, 300);
      await request(app)
        .post(`/api/fees/students/${a.students[0]!.id}/payments`)
        .set('Authorization', director)
        .send({ amount: 60, months: ['YEAR'] })
        .expect(201);

      const data = await read();

      expect(campus(data, tenant.subSchoolId).fees).toMatchObject({
        due: 200,
        received: 60,
        balance: 140,
      });
      expect(campus(data, second).fees).toMatchObject({ due: 300, received: 0, balance: 300 });
      const group = data.totals.fees;
      expect(group).toHaveLength(1);
      expect(group[0]).toMatchObject({ due: 500, received: 60, balance: 440 });
    });
  });

  describe('as a spreadsheet', () => {
    const download = (query = '', token = admin) =>
      request(app)
        .get(`/api/group/overview/export${query}`)
        .set('Authorization', token)
        .buffer(true)
        .parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => done(null, Buffer.concat(chunks)));
        });

    it('lists the campuses and the fees of each currency, in the language asked for', async () => {
      const a = await enrolled(tenant.subSchoolId, 1);
      await enrolled(second, 1);
      const director = await session('director');
      await request(app)
        .post(`/api/fees/classes/${a.klass.id}/items`)
        .set('Authorization', director)
        .send({ label: 'Scolarité', amount: 100, frequency: 'YEARLY' })
        .expect(201);

      const res = await download('?locale=en').expect(200);

      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toContain(
        `groupe-${schoolYearOf(new Date())}.xlsx`,
      );
      const { texts, numbers, sheets } = xlsxContent(res.body as Buffer);
      expect(sheets).toEqual(['Campuses', 'Fees']);
      expect(texts).toEqual(expect.arrayContaining(['Campus', 'Students', 'Collected', 'Group']));
      // Both campuses are named, and what the first one is owed is in the fees sheet.
      const names = await db
        .select()
        .from(subSchools)
        .where(eq(subSchools.schoolId, tenant.schoolId));
      for (const campus of names) expect(texts).toContain(campus.name);
      expect(numbers).toContain(100);
    });

    it('is for the administrator of the group only, and refuses an unknown language', async () => {
      await download('', await session('director')).expect(403);
      await download('?locale=xx').expect(400);
      await request(app).get('/api/group/overview/export').expect(401);
    });
  });
});
