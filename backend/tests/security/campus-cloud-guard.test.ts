import request from 'supertest';
import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import {
  classes,
  enrollments,
  examResults,
  exams,
  parentStudents,
  students,
  syncSettings,
  teacherSchools,
  teachers,
  userIdentifiers,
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
  linkParentToStudent,
} from '../setup/factories';

const app = createApp();
const servers = new SchoolServersService();

/** A campus full of people and classes, then given its own server. */
async function campus() {
  const tenant = await createTenant();
  const id = tenant.subSchoolId;
  const { user: admin, worker } = await createAdminIn(id);
  const student = await createStudent(id);
  const klass = await createClass(id);
  const course = await createCourse(id);
  const period = await createAcademicPeriod(id);
  const parent = await createParent(id);
  await linkParentToStudent(parent.id, student.id);
  await createEnrollment(student.id, klass.id);
  const { teacher, user: teacherUser } = await createTeacherIn(id);
  const studentUser = await createUser('student', { studentId: student.id });
  const [exam] = await db
    .insert(exams)
    .values({
      title: 'Contrôle',
      courseId: course.id,
      classId: klass.id,
      subSchoolId: id,
      academicPeriodId: period.id,
      examDate: new Date('2026-11-10'),
    })
    .returning();
  const { code } = await servers.generateCode(id, admin.id);
  await servers.activate({ code });
  return { tenant, admin, worker, student, klass, parent, teacher, teacherUser, studentUser, exam };
}
type Campus = Awaited<ReturnType<typeof campus>>;

/** What the database says when the guard refuses. */
const refused = (work: PromiseLike<unknown>) =>
  expect(work).rejects.toMatchObject({ cause: { code: 'EC001' } });

describe("the cloud no longer writes a school's own data (ADR-010 D1)", () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });

  it('refuses to add, change or remove a student, whatever the table', async () => {
    await refused(createStudent(c.tenant.subSchoolId));
    await refused(
      db.update(students).set({ firstName: 'Autre' }).where(eq(students.id, c.student.id)),
    );
    await refused(db.delete(students).where(eq(students.id, c.student.id)));
    await refused(createClass(c.tenant.subSchoolId));
    await refused(db.update(classes).set({ name: 'X' }).where(eq(classes.id, c.klass.id)));
    await refused(createEnrollment(c.student.id, c.klass.id));
    await refused(db.delete(enrollments).where(eq(enrollments.studentId, c.student.id)));
    await refused(db.delete(parentStudents).where(eq(parentStudents.studentId, c.student.id)));
    await refused(db.update(exams).set({ title: 'X' }).where(eq(exams.id, c.exam.id)));
    await refused(
      db.insert(examResults).values({ examId: c.exam.id, studentId: c.student.id, score: '12' }),
    );
    await refused(createCourse(c.tenant.subSchoolId));
    await refused(createAcademicPeriod(c.tenant.subSchoolId));
    await refused(createParent(c.tenant.subSchoolId));
    expect(
      (await db.select().from(students).where(eq(students.id, c.student.id)))[0].firstName,
    ).toBe(c.student.firstName);
  });

  it('refuses a teacher and the accounts of the school', async () => {
    await refused(db.update(teachers).set({ firstName: 'X' }).where(eq(teachers.id, c.teacher.id)));
    await refused(db.delete(teacherSchools).where(eq(teacherSchools.teacherId, c.teacher.id)));
    await refused(createUser('teacher', { teacherId: c.teacher.id }));
    await refused(db.update(users).set({ password: 'x' }).where(eq(users.id, c.studentUser.id)));
    await refused(
      db.update(users).set({ isActive: 'false' }).where(eq(users.id, c.teacherUser.id)),
    );
    await refused(db.delete(userIdentifiers).where(eq(userIdentifiers.userId, c.studentUser.id)));
  });

  it('still lets the cloud record that someone signed in', async () => {
    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, c.studentUser.id));

    expect(
      (await db.select().from(users).where(eq(users.id, c.studentUser.id)))[0].lastLoginAt,
    ).not.toBeNull();
  });

  it('leaves alone a campus without a server, and another group', async () => {
    const free = await createTenant();
    const stranger = await createStudent(free.subSchoolId);
    await db.update(students).set({ firstName: 'Libre' }).where(eq(students.id, stranger.id));
    const sibling = await createSubSchool(c.tenant.schoolId);

    await createStudent(sibling);
    await createClass(sibling);
  });

  it('lets the school itself write, and what the school sends', async () => {
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    await createStudent(c.tenant.subSchoolId);
    await db.delete(syncSettings);

    await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL ecolinga.applying_sync = 'on'`);
      await tx.update(students).set({ firstName: 'Reçu' }).where(eq(students.id, c.student.id));
    });
  });

  it('stops guarding once the server is revoked', async () => {
    await servers.revoke(c.tenant.subSchoolId, c.admin.id);

    await createStudent(c.tenant.subSchoolId);
  });

  it('says so to the person at the screen', async () => {
    const admin = bearer({
      id: c.admin.id,
      role: 'admin',
      schoolId: c.tenant.schoolId,
      subSchoolId: c.tenant.subSchoolId,
    });

    const res = await request(app)
      .post('/api/classes')
      .set('Authorization', admin)
      .send({ name: '7ème B', subSchoolId: c.tenant.subSchoolId })
      .expect(409);

    expect(res.body.error).toMatchObject({ code: 'AT_SCHOOL' });
    expect(res.body.error.message).toContain('a son propre serveur');
  });
});
