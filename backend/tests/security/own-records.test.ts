import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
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
  createUser,
  createTeacherIn,
  linkParentToStudent,
  type Tenant,
} from '../setup/factories';

const app = createApp();

const as = (tenant: Tenant, role: 'student' | 'parent' | 'director', userId: string) =>
  bearer({ id: userId, role, schoolId: tenant.schoolId, subSchoolId: tenant.subSchoolId });

describe('a student or a parent reads only their own records', () => {
  let tenant: Tenant;
  let mine: { id: string };
  let other: { id: string };
  let student: { auth: string };
  let parent: { auth: string };
  let staff: string;

  beforeEach(async () => {
    tenant = await createTenant();
    mine = await createStudent(tenant.subSchoolId);
    other = await createStudent(tenant.subSchoolId);

    const studentUser = await createUser('student', { studentId: mine.id });
    student = { auth: as(tenant, 'student', studentUser.id) };

    const parentRow = await createParent(tenant.subSchoolId);
    await linkParentToStudent(parentRow.id, mine.id);
    const parentUser = await createUser('parent', { parentId: parentRow.id });
    parent = { auth: as(tenant, 'parent', parentUser.id) };

    const { user: admin } = await createAdminIn(tenant.subSchoolId);
    staff = bearer({
      id: admin.id,
      role: 'admin',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });

    // One grade for each of the two students, entered by the school.
    const klass = await createClass(tenant.subSchoolId);
    const course = await createCourse(tenant.subSchoolId);
    const period = await createAcademicPeriod(tenant.subSchoolId);
    await createEnrollment(mine.id, klass.id);
    await createEnrollment(other.id, klass.id);
    const { teacher } = await createTeacherIn(tenant.subSchoolId);
    for (const s of [mine, other]) {
      await request(app)
        .post('/api/grades')
        .set('Authorization', staff)
        .send({
          subSchoolId: tenant.subSchoolId,
          studentId: s.id,
          courseId: course.id,
          classId: klass.id,
          academicPeriodId: period.id,
          teacherId: teacher.id,
          gradeType: 'homework',
          score: 14,
        })
        .expect(201);
    }
  });

  const grades = (auth: string) =>
    request(app).get(`/api/grades?subSchoolId=${tenant.subSchoolId}`).set('Authorization', auth);

  it('lists only their own grades', async () => {
    const asStudent = await grades(student.auth).expect(200);
    expect(asStudent.body.data.map((g: { studentId: string }) => g.studentId)).toEqual([mine.id]);

    const asParent = await grades(parent.auth).expect(200);
    expect(asParent.body.data.map((g: { studentId: string }) => g.studentId)).toEqual([mine.id]);
  });

  it('still lists every grade to the school', async () => {
    const all = await grades(staff).expect(200);
    expect(all.body.data).toHaveLength(2);
  });

  it("refuses another student's grade by its id", async () => {
    const all = await grades(staff).expect(200);
    const others = all.body.data.find((g: { studentId: string }) => g.studentId === other.id);
    const own = all.body.data.find((g: { studentId: string }) => g.studentId === mine.id);

    for (const who of [student, parent]) {
      await request(app)
        .get(`/api/grades/${others.id}?subSchoolId=${tenant.subSchoolId}`)
        .set('Authorization', who.auth)
        .expect(403);
      await request(app)
        .get(`/api/grades/${own.id}?subSchoolId=${tenant.subSchoolId}`)
        .set('Authorization', who.auth)
        .expect(200);
    }
  });

  it("refuses another student's results and keeps their own", async () => {
    for (const who of [student, parent]) {
      await request(app)
        .get(`/api/exams/students/${other.id}/results?subSchoolId=${tenant.subSchoolId}`)
        .set('Authorization', who.auth)
        .expect(403);
      await request(app)
        .get(`/api/exams/students/${mine.id}/results?subSchoolId=${tenant.subSchoolId}`)
        .set('Authorization', who.auth)
        .expect(200);
    }
  });

  it('closes the results of a whole exam to a student', async () => {
    await request(app)
      .get(`/api/exams/${crypto.randomUUID()}/results?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', student.auth)
      .expect(403);
  });

  it("refuses another student's profile and gives a student their own", async () => {
    await request(app)
      .get(`/api/students/${other.id}?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', student.auth)
      .expect(403);
    await request(app)
      .get(`/api/students/${other.id}?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', parent.auth)
      .expect(403);

    const me = await request(app)
      .get(`/api/students/me?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', student.auth)
      .expect(200);
    expect(me.body.data.id).toBe(mine.id);

    await request(app)
      .get(`/api/students/${mine.id}?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', parent.auth)
      .expect(200);
  });

  it('serves the list of unassigned students to the school, not an id error', async () => {
    await request(app)
      .get(`/api/students/unassigned?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', staff)
      .expect(200);
  });
});
