import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import {
  grades,
  schoolServerExports,
  studentAttendances,
  subSchoolLogos,
  users,
} from '@/db/schema';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import { bearer } from '../setup/auth';
import {
  createAcademicPeriod,
  createAdminIn,
  createClass,
  createCourse,
  createEnrollment,
  createParent,
  createStudent,
  createSubSchool,
  createTeacherIn,
  createTenant,
  createUser,
  createWorker,
  linkParentToStudent,
  type Tenant,
} from '../setup/factories';

const app = createApp();
const servers = new SchoolServersService();

/** A campus's own server, activated as the school's PC would. */
async function serverOf(subSchoolId: string, adminId: string) {
  const { code } = await servers.generateCode(subSchoolId, adminId);
  return servers.activate({ code });
}

/** A campus with someone of each kind, a class, a grade and an attendance. */
async function populate(subSchoolId: string) {
  const { user: admin, worker } = await createAdminIn(subSchoolId);
  const { teacher, user: teacherUser } = await createTeacherIn(subSchoolId);
  const student = await createStudent(subSchoolId);
  const parent = await createParent(subSchoolId);
  await linkParentToStudent(parent.id, student.id);
  const klass = await createClass(subSchoolId);
  await createEnrollment(student.id, klass.id);
  const course = await createCourse(subSchoolId);
  const period = await createAcademicPeriod(subSchoolId);
  await db.insert(grades).values({
    subSchoolId,
    studentId: student.id,
    courseId: course.id,
    classId: klass.id,
    academicPeriodId: period.id,
    gradeType: 'homework',
    score: '15',
    gradedBy: teacherUser.id,
    teacherId: teacher.id,
  });
  await db.insert(studentAttendances).values({
    subSchoolId,
    studentId: student.id,
    date: '2026-11-02',
    status: 'PRESENT',
  });
  return { admin, worker, teacher, teacherUser, student };
}

const snapshotAs = (token: string) =>
  request(app).get('/api/school-servers/snapshot').set('Authorization', `Server ${token}`);

describe('campus snapshot for its server (ADR-013 D4)', () => {
  let tenant: Tenant;
  let campus: Awaited<ReturnType<typeof populate>>;

  beforeEach(async () => {
    tenant = await createTenant();
    campus = await populate(tenant.subSchoolId);
    // Another campus of the same school, and another school: none of it may leave.
    await populate(await createSubSchool(tenant.schoolId));
    await populate((await createTenant()).subSchoolId);
  });

  it("hands over the campus's data, and only the campus's", async () => {
    const { token } = await serverOf(tenant.subSchoolId, campus.admin.id);

    const response = await snapshotAs(token).expect(200);
    const { tables, subSchoolId, format } = response.body.data;

    expect(format).toBe(7);
    expect(subSchoolId).toBe(tenant.subSchoolId);
    expect(tables.sub_schools.map((s: { id: string }) => s.id)).toEqual([tenant.subSchoolId]);
    expect(tables.schools.map((s: { id: string }) => s.id)).toEqual([tenant.schoolId]);
    expect(tables.students.map((s: { id: string }) => s.id)).toEqual([campus.student.id]);
    expect(tables.teachers.map((t: { id: string }) => t.id)).toEqual([campus.teacher.id]);

    // Every row that names a campus names this one.
    for (const [name, rows] of Object.entries(tables) as [string, Record<string, unknown>[]][]) {
      for (const row of rows) {
        if ('subSchoolId' in row) expect(row.subSchoolId, name).toBe(tenant.subSchoolId);
      }
      if (['grades', 'student_attendances', 'enrollments', 'parent_students'].includes(name)) {
        expect(rows, name).toHaveLength(1);
      }
    }
    // Rows reached through another table stay within the campus too.
    expect(tables.enrollments[0].studentId).toBe(campus.student.id);
    expect(tables.parent_students[0].studentId).toBe(campus.student.id);
  });

  it("carries the campus's logo as base64, and no other campus's", async () => {
    const { token } = await serverOf(tenant.subSchoolId, campus.admin.id);
    const logo = Buffer.from('\x89PNG-this-campus');
    await db
      .insert(subSchoolLogos)
      .values({ subSchoolId: tenant.subSchoolId, mime: 'image/png', data: logo });
    const sibling = await createSubSchool(tenant.schoolId);
    await db
      .insert(subSchoolLogos)
      .values({ subSchoolId: sibling, mime: 'image/png', data: Buffer.from('another campus') });

    const { tables } = (await snapshotAs(token).expect(200)).body.data;

    expect(tables.sub_school_logos).toHaveLength(1);
    expect(tables.sub_school_logos[0].subSchoolId).toBe(tenant.subSchoolId);
    expect(Buffer.from(tables.sub_school_logos[0].data, 'base64').equals(logo)).toBe(true);
  });

  it('carries the password hashes, so people keep their password offline', async () => {
    const { token } = await serverOf(tenant.subSchoolId, campus.admin.id);

    const { tables } = (await snapshotAs(token).expect(200)).body.data;

    const [stored] = await db.select().from(users).where(eq(users.id, campus.teacherUser.id));
    const exported = tables.users.find((u: { id: string }) => u.id === campus.teacherUser.id);
    expect(exported.password).toBe(stored.password);
    expect(exported.password).toMatch(/^\$2[aby]\$/);
    const userIds = new Set(tables.users.map((u: { id: string }) => u.id));
    for (const identifier of tables.user_identifiers)
      expect(userIds.has(identifier.userId)).toBe(true);
  });

  it('never hands over a super-admin, even one linked to the campus', async () => {
    const worker = await createWorker(tenant.subSchoolId);
    const superAdmin = await createUser('super_admin', { workerId: worker.id });
    const { token } = await serverOf(tenant.subSchoolId, campus.admin.id);

    const { tables } = (await snapshotAs(token).expect(200)).body.data;

    expect(tables.users.map((u: { id: string }) => u.id)).not.toContain(superAdmin.id);
    expect(tables.users.every((u: { role: string }) => u.role !== 'super_admin')).toBe(true);
    expect(tables.user_identifiers.map((i: { userId: string }) => i.userId)).not.toContain(
      superAdmin.id,
    );
  });

  it('records each export, and asks for it not to be cached', async () => {
    const { token, serverId } = await serverOf(tenant.subSchoolId, campus.admin.id);

    const response = await snapshotAs(token).expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
    const [log] = await db
      .select()
      .from(schoolServerExports)
      .where(eq(schoolServerExports.serverId, serverId));
    expect(log).toMatchObject({ subSchoolId: tenant.subSchoolId });
    // The admin's and the teacher's accounts: the student and parent here have none.
    expect(log.rowCounts).toMatchObject({ students: 1, users: 2, grades: 1 });
  });

  it("refuses a revoked server and a person's session", async () => {
    const { token } = await serverOf(tenant.subSchoolId, campus.admin.id);
    await servers.revoke(tenant.subSchoolId, campus.admin.id);

    await snapshotAs(token).expect(401);
    await request(app)
      .get('/api/school-servers/snapshot')
      .set(
        'Authorization',
        bearer({
          id: campus.admin.id,
          role: 'admin',
          schoolId: tenant.schoolId,
          subSchoolId: tenant.subSchoolId,
        }),
      )
      .expect(401);
    expect(await db.select().from(schoolServerExports)).toHaveLength(0);
  });
});
