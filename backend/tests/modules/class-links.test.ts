import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { classCourses, courses, schedules } from '@/db/schema';
import { bearer } from '../setup/auth';
import {
  createClass,
  createCourse,
  createEnrollment,
  createStudent,
  createTeacherIn,
  createTenant,
  type Tenant,
} from '../setup/factories';

const app = createApp();

const adminOf = (tenant: Tenant) =>
  bearer({
    id: crypto.randomUUID(),
    email: 'admin@test.local',
    role: 'admin',
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });

const get = (tenant: Tenant, path: string) =>
  request(app)
    .get(`${path}?subSchoolId=${tenant.subSchoolId}`)
    .set('Authorization', adminOf(tenant))
    .expect(200);

const scheduleTeacher = async (
  tenant: Tenant,
  teacherId: string,
  classId: string,
  courseId: string,
) => {
  await db.insert(schedules).values({
    classId,
    courseId,
    teacherId,
    dayOfWeek: 'MONDAY',
    startTime: '08:00',
    endTime: '09:00',
    academicYear: '2026-2027',
    subSchoolId: tenant.subSchoolId,
  });
};

describe('links between classes, students and teachers', () => {
  let tenant: Tenant;

  beforeEach(async () => {
    tenant = await createTenant();
  });

  describe('classes list', () => {
    it('counts the students enrolled, not the archived ones', async () => {
      const klass = await createClass(tenant.subSchoolId);
      const empty = await createClass(tenant.subSchoolId);
      await createEnrollment((await createStudent(tenant.subSchoolId)).id, klass.id);
      await createEnrollment((await createStudent(tenant.subSchoolId)).id, klass.id);
      const left = await createEnrollment((await createStudent(tenant.subSchoolId)).id, klass.id);
      await request(app)
        .delete(`/api/enrollments/${left.id}`)
        .set('Authorization', adminOf(tenant))
        .expect(204);

      const res = await get(tenant, '/api/classes');
      const byId = new Map(res.body.data.map((c: { id: string }) => [c.id, c]));

      expect(byId.get(klass.id)).toMatchObject({ studentsCount: 2, teacher: [] });
      expect(byId.get(empty.id)).toMatchObject({ studentsCount: 0, teacher: [] });
    });

    it('lists the teachers of the timetable and of the class courses, once each', async () => {
      const klass = await createClass(tenant.subSchoolId);
      const timetabled = await createTeacherIn(tenant.subSchoolId);
      const owner = await createTeacherIn(tenant.subSchoolId);
      const course = await createCourse(tenant.subSchoolId);
      const ownedCourse = await createCourse(tenant.subSchoolId);

      await scheduleTeacher(tenant, timetabled.teacher.id, klass.id, course.id);
      await db
        .update(courses)
        .set({ teacherId: owner.teacher.id })
        .where(eq(courses.id, ownedCourse.id));
      await db.insert(classCourses).values({ classId: klass.id, courseId: ownedCourse.id });
      // The timetabled teacher also owns a course of the class: still one entry.
      await db
        .update(courses)
        .set({ teacherId: timetabled.teacher.id })
        .where(eq(courses.id, course.id));
      await db.insert(classCourses).values({ classId: klass.id, courseId: course.id });

      const res = await get(tenant, '/api/classes');
      const row = res.body.data.find((c: { id: string }) => c.id === klass.id);

      expect([...row.teacher].sort()).toEqual(
        [
          `${timetabled.teacher.firstName} ${timetabled.teacher.lastName}`,
          `${owner.teacher.firstName} ${owner.teacher.lastName}`,
        ].sort(),
      );
    });
  });

  describe('students', () => {
    it('shows the class a student is enrolled in, and none when there is not', async () => {
      const klass = await createClass(tenant.subSchoolId);
      const enrolled = await createStudent(tenant.subSchoolId);
      const alone = await createStudent(tenant.subSchoolId);
      await createEnrollment(enrolled.id, klass.id);

      const res = await get(tenant, '/api/students');
      const byId = new Map(res.body.data.map((s: { id: string }) => [s.id, s]));

      expect(byId.get(enrolled.id)).toMatchObject({ classId: klass.id, className: klass.name });
      expect(byId.get(alone.id)).toMatchObject({ classId: null, className: null });
    });

    it('enrols a new student in the class chosen at creation', async () => {
      const klass = await createClass(tenant.subSchoolId);

      const created = await request(app)
        .post('/api/students')
        .set('Authorization', adminOf(tenant))
        .send({
          subSchoolId: tenant.subSchoolId,
          classId: klass.id,
          firstName: 'Ada',
          lastName: 'Lovelace',
          email: 'ada@test.local',
          gender: 'female',
          dateOfBirth: '2012-05-05',
          enrollmentDate: '2026-09-01',
        })
        .expect(201);

      const res = await get(tenant, '/api/students');
      const row = res.body.data.find((s: { id: string }) => s.id === created.body.data.id);
      expect(row).toMatchObject({ classId: klass.id, className: klass.name });
    });

    it('refuses a class of another school and creates nothing', async () => {
      const foreign = await createClass((await createTenant()).subSchoolId);

      await request(app)
        .post('/api/students')
        .set('Authorization', adminOf(tenant))
        .send({
          subSchoolId: tenant.subSchoolId,
          classId: foreign.id,
          firstName: 'Bob',
          lastName: 'Builder',
          email: 'bob@test.local',
          gender: 'male',
          dateOfBirth: '2012-05-05',
          enrollmentDate: '2026-09-01',
        })
        .expect(404);

      const res = await get(tenant, '/api/students');
      expect(res.body.data).toEqual([]);
    });
  });

  describe('teachers', () => {
    it('lists the classes of a teacher, empty when they have none', async () => {
      const klass = await createClass(tenant.subSchoolId);
      const course = await createCourse(tenant.subSchoolId);
      const busy = await createTeacherIn(tenant.subSchoolId);
      const free = await createTeacherIn(tenant.subSchoolId);
      await scheduleTeacher(tenant, busy.teacher.id, klass.id, course.id);

      const res = await get(tenant, '/api/teachers');
      const byId = new Map(res.body.data.map((t: { id: string }) => [t.id, t]));

      expect(byId.get(busy.teacher.id)).toMatchObject({
        classes: [{ id: klass.id, name: klass.name }],
      });
      expect(byId.get(free.teacher.id)).toMatchObject({ classes: [] });
    });
  });
});
