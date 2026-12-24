import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { bearer } from '../setup/auth';
import {
  createClass,
  createCourse,
  createParent,
  createStudent,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

/** More writes that point at an id: the one of another school is not found, whatever the body. */
describe('more writes that point at what belongs to another school', () => {
  let mine: Tenant;
  let theirs: Tenant;
  let director: string;
  let their: {
    student: { id: string };
    parent: { id: string };
    klass: { id: string };
    course: { id: string };
  };
  let own: { student: { id: string }; klass: { id: string }; course: { id: string } };

  const post = (path: string, body: object) =>
    request(app).post(path).set('Authorization', director).send(body);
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
    their = {
      student: await createStudent(theirs.subSchoolId),
      parent: await createParent(theirs.subSchoolId),
      klass: await createClass(theirs.subSchoolId),
      course: await createCourse(theirs.subSchoolId),
    };
    own = {
      student: await createStudent(mine.subSchoolId),
      klass: await createClass(mine.subSchoolId),
      course: await createCourse(mine.subSchoolId),
    };
  });

  it("refuses an attendance mark in another school's class or course", async () => {
    const mark = (over: object) =>
      post('/api/attendances/students', {
        subSchoolId: mine.subSchoolId,
        studentId: own.student.id,
        classId: own.klass.id,
        date: '2026-12-01',
        status: 'PRESENT',
        ...over,
      });
    refused(await mark({ classId: their.klass.id }), 'class');
    refused(await mark({ courseId: their.course.id }), 'course');
    expect((await mark({})).status).toBe(201);
  });

  it("refuses a batch of marks that names another school's class", async () => {
    const batch = (classId: string) =>
      post('/api/attendances/students/bulk', {
        subSchoolId: mine.subSchoolId,
        date: '2026-12-01',
        records: [{ studentId: own.student.id, classId, status: 'PRESENT' }],
      });
    refused(await batch(their.klass.id));
    expect((await batch(own.klass.id)).status).toBeLessThan(300);
  });

  it("refuses a live session on another school's class or course", async () => {
    const open = (body: object) => post(`/api/live-sessions?subSchoolId=${mine.subSchoolId}`, body);
    refused(await open({ classId: their.klass.id }), 'class');
    refused(await open({ courseId: their.course.id }), 'course');
    expect((await open({ classId: own.klass.id })).status).toBe(201);
  });

  it("refuses to link a new parent to another school's students", async () => {
    const create = async (studentIds: string[]) =>
      post('/api/parents', {
        userId: (await createUser('parent')).id,
        firstName: 'Anne',
        lastName: 'Nzuzi',
        email: `anne-${Math.random().toString(36).slice(2)}@test.local`,
        gender: 'female',
        subSchoolId: mine.subSchoolId,
        studentIds,
      });
    refused(await create([their.student.id]));
    expect((await create([own.student.id])).status).toBe(201);
  });

  it("refuses a new student in another school's class or linked to its parent", async () => {
    const create = (over: object) =>
      post('/api/students', {
        firstName: 'Paul',
        lastName: 'Mbuyi',
        email: `paul-${Math.random().toString(36).slice(2)}@test.local`,
        gender: 'male',
        dateOfBirth: '2012-01-01',
        enrollmentDate: '2026-09-01',
        subSchoolId: mine.subSchoolId,
        ...over,
      });
    refused(await create({ classId: their.klass.id }), 'class');
    refused(await create({ parentId: their.parent.id }), 'parent');
    expect((await create({ classId: own.klass.id })).status).toBe(201);
  });
});
