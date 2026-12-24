import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { bearer } from '../setup/auth';
import {
  createAcademicPeriod,
  createClass,
  createCourse,
  createEnrollment,
  createStudent,
  createTeacherIn,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

/**
 * A write that points at something by its id, or at a campus by the body, must stay inside the
 * campus of the account: an id from another school is not found, whatever the body says.
 */
describe('writes that point at what belongs to another school', () => {
  let mine: Tenant;
  let theirs: Tenant;
  let director: string;
  let admin: string;
  let their: {
    student: { id: string };
    klass: { id: string };
    course: { id: string };
    period: { id: string };
    teacher: { id: string };
  };
  let own: {
    student: { id: string };
    klass: { id: string };
    course: { id: string };
    period: { id: string };
    teacher: { id: string };
  };

  const send = (
    method: 'post' | 'put' | 'patch',
    path: string,
    body: object = {},
    token = director,
  ) => request(app)[method](path).set('Authorization', token).send(body);
  /** Not found or not allowed: never a validation error, which would prove nothing about isolation. */
  const refused = (res: { status: number; body: unknown }, what = '') =>
    expect([403, 404], `${what} ${JSON.stringify(res.body)}`).toContain(res.status);

  beforeEach(async () => {
    mine = await createTenant();
    theirs = await createTenant();
    director = bearer({
      id: (await createUser('director')).id,
      role: 'director',
      schoolId: mine.schoolId,
      subSchoolId: mine.subSchoolId,
    });
    admin = bearer({
      id: (await createUser('admin')).id,
      role: 'admin',
      schoolId: mine.schoolId,
      subSchoolId: mine.subSchoolId,
    });
    const student = await createStudent(theirs.subSchoolId);
    const klass = await createClass(theirs.subSchoolId);
    await createEnrollment(student.id, klass.id);
    their = {
      student,
      klass,
      course: await createCourse(theirs.subSchoolId),
      period: await createAcademicPeriod(theirs.subSchoolId),
      teacher: (await createTeacherIn(theirs.subSchoolId)).teacher,
    };
    own = {
      student: await createStudent(mine.subSchoolId),
      klass: await createClass(mine.subSchoolId),
      course: await createCourse(mine.subSchoolId),
      period: await createAcademicPeriod(mine.subSchoolId),
      teacher: (await createTeacherIn(mine.subSchoolId)).teacher,
    };
    await createEnrollment(own.student.id, own.klass.id);
  });

  it('refuses to assign a teacher to a campus of another school', async () => {
    const { teacher } = await createTeacherIn(mine.subSchoolId);
    const res = await send('post', `/api/teachers/${teacher.id}/assign`, {
      subSchoolId: theirs.subSchoolId,
      hireDate: '2026-09-01',
    });
    refused(res);
  });

  it('refuses to assign a teacher of another school to the campus of the account', async () => {
    const res = await send('post', `/api/teachers/${their.teacher.id}/assign`, {
      subSchoolId: mine.subSchoolId,
      hireDate: '2026-09-01',
    });
    refused(res);
  });

  it('refuses a conversation in a campus of another school', async () => {
    const res = await send('post', '/api/chats', {
      type: 'group',
      name: 'Intrus',
      memberIds: [(await createUser('teacher')).id],
      subSchoolId: theirs.subSchoolId,
    });
    refused(res);
  });

  it("refuses a grade for another school's student, class, course or period", async () => {
    const body = (over: object) => ({
      subSchoolId: mine.subSchoolId,
      studentId: own.student.id,
      classId: own.klass.id,
      courseId: own.course.id,
      academicPeriodId: own.period.id,
      gradeType: 'homework',
      score: 12,
      ...over,
    });
    for (const foreign of [
      { studentId: their.student.id },
      { classId: their.klass.id },
      { courseId: their.course.id },
      { academicPeriodId: their.period.id },
    ]) {
      refused(await send('post', '/api/grades', body(foreign)), JSON.stringify(foreign));
    }
    expect((await send('post', '/api/grades', body({}))).status).toBe(201);
  });

  it("refuses an exam on another school's class or course", async () => {
    const body = (over: object) => ({
      subSchoolId: mine.subSchoolId,
      title: 'Contrôle',
      type: 'quiz',
      courseId: own.course.id,
      classId: own.klass.id,
      examDate: '2026-11-10',
      ...over,
    });
    refused(await send('post', '/api/exams', body({ classId: their.klass.id })));
    refused(await send('post', '/api/exams', body({ courseId: their.course.id })));
    expect((await send('post', '/api/exams', body({}))).status).toBe(201);
  });

  it("refuses a fee line on another school's class, and a payment for its student", async () => {
    expect(
      (
        await send('post', `/api/fees/classes/${own.klass.id}/items`, {
          label: 'Scolarité',
          amount: 100,
          frequency: 'YEARLY',
        })
      ).status,
    ).toBe(201);
    refused(
      await send('post', `/api/fees/classes/${their.klass.id}/items`, {
        label: 'Scolarité',
        amount: 100,
        frequency: 'YEARLY',
      }),
    );
    refused(
      await send('post', `/api/fees/students/${their.student.id}/payments`, {
        amount: 10,
        months: ['YEAR'],
      }),
    );
  });

  it("refuses to enroll another school's student, or into another school's class", async () => {
    refused(
      await send('post', '/api/enrollments', {
        studentId: their.student.id,
        classId: own.klass.id,
      }),
    );
    refused(
      await send('post', '/api/enrollments', {
        studentId: own.student.id,
        classId: their.klass.id,
      }),
    );
  });

  it("refuses a timetable slot that uses another school's class, course or teacher", async () => {
    const body = (over: object) => ({
      subSchoolId: mine.subSchoolId,
      classId: own.klass.id,
      courseId: own.course.id,
      teacherId: own.teacher.id,
      dayOfWeek: 'MONDAY',
      startTime: '08:00',
      endTime: '09:00',
      academicYear: '2026-2027',
      ...over,
    });
    const ok = await send('post', '/api/schedules', body({}), admin);
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    refused(await send('post', '/api/schedules', body({ teacherId: their.teacher.id }), admin));
    refused(await send('post', '/api/schedules', body({ classId: their.klass.id }), admin));
    refused(await send('post', '/api/schedules', body({ courseId: their.course.id }), admin));
  });

  it("refuses to promote another school's students", async () => {
    const res = await send('post', '/api/promotions', {
      year: '2026-2027',
      fromClassId: their.klass.id,
      moves: [{ studentId: their.student.id, toClassId: own.klass.id }],
    });
    refused(res);
  });

  it('gives the right answer where the body is the account own', async () => {
    const fresh = await createStudent(mine.subSchoolId);
    const res = await send('post', '/api/enrollments', {
      studentId: fresh.id,
      classId: own.klass.id,
    });
    expect(res.status).toBe(201);
  });
});
