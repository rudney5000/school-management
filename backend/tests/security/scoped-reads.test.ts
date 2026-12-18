import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { courses, exams, schedules } from '@/db/schema';
import { bearer } from '../setup/auth';
import {
  createAcademicPeriod,
  createAdminIn,
  createClass,
  createCourse,
  createEnrollment,
  createParent,
  createStudent,
  createTenant,
  createTeacherIn,
  createUser,
  linkParentToStudent,
  type Tenant,
} from '../setup/factories';

const app = createApp();

/**
 * Two classes. Student `mine` is in class A, student `other` in class B. A teacher gives
 * course A to class A, and another teacher gives course B to class B.
 */
describe('a student, a parent or a teacher reads only what concerns them', () => {
  let tenant: Tenant;
  let mine: { id: string };
  let other: { id: string };
  let classA: { id: string };
  let classB: { id: string };
  let examB: { id: string };
  let courseA: { id: string };
  let courseB: { id: string };
  let periodId: string;
  let student: string;
  let parent: string;
  let teacher: string;
  let staff: string;

  const token = (role: 'student' | 'parent' | 'teacher' | 'admin', id: string) =>
    bearer({ id, role, schoolId: tenant.schoolId, subSchoolId: tenant.subSchoolId });
  const get = (path: string, auth: string) =>
    request(app).get(`${path}?subSchoolId=${tenant.subSchoolId}`).set('Authorization', auth);

  beforeEach(async () => {
    tenant = await createTenant();
    mine = await createStudent(tenant.subSchoolId);
    other = await createStudent(tenant.subSchoolId);
    classA = await createClass(tenant.subSchoolId);
    classB = await createClass(tenant.subSchoolId);
    await createEnrollment(mine.id, classA.id);
    await createEnrollment(other.id, classB.id);

    courseA = await createCourse(tenant.subSchoolId);
    courseB = await createCourse(tenant.subSchoolId);
    const { teacher: teacherA, user: teacherUser } = await createTeacherIn(tenant.subSchoolId);
    const { teacher: teacherB } = await createTeacherIn(tenant.subSchoolId);
    await db.update(courses).set({ teacherId: teacherA.id }).where(eq(courses.id, courseA.id));
    await db.update(courses).set({ teacherId: teacherB.id }).where(eq(courses.id, courseB.id));

    for (const [klass, course, t] of [
      [classA, courseA, teacherA],
      [classB, courseB, teacherB],
    ] as const) {
      await db.insert(schedules).values({
        classId: klass.id,
        courseId: course.id,
        teacherId: t.id,
        dayOfWeek: 'MONDAY',
        startTime: '08:00',
        endTime: '09:00',
        academicYear: '2026-2027',
        subSchoolId: tenant.subSchoolId,
      });
    }

    const period = await createAcademicPeriod(tenant.subSchoolId);
    periodId = period.id;
    const created: { id: string }[] = [];
    for (const [klass, course] of [
      [classA, courseA],
      [classB, courseB],
    ] as const) {
      const [row] = await db
        .insert(exams)
        .values({
          title: 'Exam',
          courseId: course.id,
          classId: klass.id,
          subSchoolId: tenant.subSchoolId,
          examDate: new Date('2026-12-01'),
          academicPeriodId: period.id,
        })
        .returning();
      created.push(row);
    }
    examB = created[1];

    const studentUser = await createUser('student', { studentId: mine.id });
    student = token('student', studentUser.id);
    const parentRow = await createParent(tenant.subSchoolId);
    await linkParentToStudent(parentRow.id, mine.id);
    const parentUser = await createUser('parent', { parentId: parentRow.id });
    parent = token('parent', parentUser.id);
    teacher = token('teacher', teacherUser.id);
    const { user: admin } = await createAdminIn(tenant.subSchoolId);
    staff = token('admin', admin.id);

    // One grade in each class, for the course given there.
    for (const [s, klass, course, t] of [
      [mine, classA, courseA, teacherA],
      [other, classB, courseB, teacherB],
    ] as const) {
      await request(app)
        .post('/api/grades')
        .set('Authorization', staff)
        .send({
          subSchoolId: tenant.subSchoolId,
          studentId: s.id,
          courseId: course.id,
          classId: klass.id,
          academicPeriodId: period.id,
          teacherId: t.id,
          gradeType: 'homework',
          score: 14,
        })
        .expect(201);
    }
  });

  const ids = (res: request.Response) => res.body.data.map((r: { id: string }) => r.id);

  it('gives a student only their own record in the list of students', async () => {
    expect(ids(await get('/api/students', student).expect(200))).toEqual([mine.id]);
  });

  it('gives a teacher only the students of the classes they teach', async () => {
    expect(ids(await get('/api/students', teacher).expect(200))).toEqual([mine.id]);
    await get(`/api/students/${other.id}`, teacher).expect(403);
    await get(`/api/students/${mine.id}`, teacher).expect(200);
  });

  it('still lists every student to the school', async () => {
    expect(await get('/api/students', staff).expect(200).then(ids)).toHaveLength(2);
  });

  it('gives a teacher only the grades of the courses they give', async () => {
    const res = await get('/api/grades', teacher).expect(200);
    expect(res.body.data.map((g: { studentId: string }) => g.studentId)).toEqual([mine.id]);

    const all = await get('/api/grades', staff).expect(200);
    const foreign = all.body.data.find((g: { studentId: string }) => g.studentId === other.id);
    await get(`/api/grades/${foreign.id}`, teacher).expect(403);
  });

  it('gives a teacher with no course nothing', async () => {
    const { user } = await createTeacherIn(tenant.subSchoolId);
    const idle = token('teacher', user.id);
    expect(await get('/api/students', idle).expect(200).then(ids)).toEqual([]);
    expect(await get('/api/grades', idle).expect(200).then(ids)).toEqual([]);
  });

  it('shows a student and a parent the timetable of their own class only', async () => {
    for (const who of [student, parent]) {
      const res = await get('/api/schedules', who).expect(200);
      expect(res.body.data.map((s: { classId: string }) => s.classId)).toEqual([classA.id]);
    }
    expect(await get('/api/schedules', staff).expect(200).then(ids)).toHaveLength(2);
  });

  it("refuses another class's timetable slot by its id", async () => {
    const all = await get('/api/schedules', staff).expect(200);
    const foreign = all.body.data.find((s: { classId: string }) => s.classId === classB.id);
    await get(`/api/schedules/${foreign.id}`, student).expect(403);
    await get(`/api/schedules/${foreign.id}`, parent).expect(403);
  });

  it("shows a student the exams of their own class only, and refuses another class's", async () => {
    const res = await get('/api/exams', student).expect(200);
    expect(res.body.data.map((e: { classId: string }) => e.classId)).toEqual([classA.id]);
    expect(await get('/api/exams', staff).expect(200).then(ids)).toHaveLength(2);

    await get(`/api/exams/${examB.id}`, student).expect(403);
    await get(`/api/exams/${examB.id}`, parent).expect(403);
  });

  const gradeBody = (studentId: string, classId: string, courseId: string) => ({
    subSchoolId: tenant.subSchoolId,
    studentId,
    courseId,
    classId,
    academicPeriodId: periodId,
    gradeType: 'oral',
    score: 12,
  });
  const post = (auth: string, body: object) =>
    request(app).post('/api/grades').set('Authorization', auth).send(body);

  it('lets a teacher enter grades in their own course only', async () => {
    await post(teacher, gradeBody(mine.id, classA.id, courseA.id)).expect(201);
    await post(teacher, gradeBody(other.id, classB.id, courseB.id)).expect(403);
    await post(staff, gradeBody(other.id, classB.id, courseB.id)).expect(201);
  });

  it("refuses a teacher's change or removal of a grade of another course", async () => {
    const all = await get('/api/grades', staff).expect(200);
    const foreign = all.body.data.find((g: { studentId: string }) => g.studentId === other.id);
    const own = all.body.data.find((g: { studentId: string }) => g.studentId === mine.id);
    const url = (id: string) => `/api/grades/${id}?subSchoolId=${tenant.subSchoolId}`;

    await request(app)
      .patch(url(foreign.id))
      .set('Authorization', teacher)
      .send({ score: 18 })
      .expect(403);
    await request(app).delete(url(foreign.id)).set('Authorization', teacher).expect(403);

    await request(app)
      .patch(url(own.id))
      .set('Authorization', teacher)
      .send({ score: 18 })
      .expect(200);
    await request(app).delete(url(foreign.id)).set('Authorization', staff).expect(204);
  });
});
