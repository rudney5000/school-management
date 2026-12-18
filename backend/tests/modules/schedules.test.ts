import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { schedules } from '@/db/schema';
import { bearer } from '../setup/auth';
import {
  createClass,
  createCourse,
  createEnrollment,
  createParent,
  createStudent,
  createTeacherIn,
  createTenant,
  createUser,
  linkParentToStudent,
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

const slot = async (tenant: Tenant, classId: string, courseId: string, teacherId: string) => {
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

describe('timetable', () => {
  let tenant: Tenant;

  beforeEach(async () => {
    tenant = await createTenant();
  });

  it('names the class, the course and the teacher of each slot', async () => {
    const klass = await createClass(tenant.subSchoolId);
    const course = await createCourse(tenant.subSchoolId);
    const { teacher } = await createTeacherIn(tenant.subSchoolId);
    await slot(tenant, klass.id, course.id, teacher.id);

    const res = await request(app)
      .get(`/api/schedules?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', adminOf(tenant))
      .expect(200);

    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({
      classId: klass.id,
      class: { id: klass.id, name: klass.name },
      course: { id: course.id, name: course.name },
      teacher: { id: teacher.id, firstName: teacher.firstName, lastName: teacher.lastName },
    });
  });

  it('names them for a parent too, and only for their children classes', async () => {
    const klass = await createClass(tenant.subSchoolId);
    const other = await createClass(tenant.subSchoolId);
    const course = await createCourse(tenant.subSchoolId);
    const { teacher } = await createTeacherIn(tenant.subSchoolId);
    await slot(tenant, klass.id, course.id, teacher.id);
    await slot(tenant, other.id, course.id, teacher.id);

    const student = await createStudent(tenant.subSchoolId);
    await createEnrollment(student.id, klass.id);
    const parent = await createParent(tenant.subSchoolId);
    await linkParentToStudent(parent.id, student.id);
    const user = await createUser('parent', { parentId: parent.id });

    const res = await request(app)
      .get('/api/schedules/me/children')
      .set(
        'Authorization',
        bearer({
          id: user.id,
          email: user.email ?? undefined,
          role: 'parent',
          schoolId: tenant.schoolId,
          subSchoolId: tenant.subSchoolId,
        }),
      )
      .expect(200);

    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].class.name).toBe(klass.name);
    expect(res.body.data[0].course.name).toBe(course.name);
    expect(res.body.data[0].teacher.lastName).toBe(teacher.lastName);
  });
});
