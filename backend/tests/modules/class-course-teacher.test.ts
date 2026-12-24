import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { courses, exams, grades } from '@/db/schema';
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

type Role = 'admin' | 'director' | 'teacher';

const session = (tenant: Tenant, userId: string, role: Role) =>
  bearer({ id: userId, role, schoolId: tenant.schoolId, subSchoolId: tenant.subSchoolId });

type Row = {
  courseId: string;
  linked: boolean;
  teacherId: string | null;
  teacherName: string | null;
  courseTeacherId: string | null;
};

describe('one teacher per subject and per class', () => {
  let tenant: Tenant;
  let director: string;
  let sixA: { id: string };
  let sixB: { id: string };
  let maths: { id: string };
  let paul: Awaited<ReturnType<typeof createTeacherIn>>;
  let marie: Awaited<ReturnType<typeof createTeacherIn>>;

  const path = (classId: string, courseId?: string) =>
    `/api/classes/${classId}/courses${courseId ? `/${courseId}` : ''}`;
  const assign = (classId: string, teacherId: string | null, token = director) =>
    request(app).put(path(classId, maths.id)).set('Authorization', token).send({ teacherId });
  const rowOf = async (classId: string) => {
    const res = await request(app).get(path(classId)).set('Authorization', director).expect(200);
    return (res.body.data.courses as Row[]).find((row) => row.courseId === maths.id)!;
  };
  /** A grade entered by `token` for maths in `classId`, the status being what the test checks. */
  const enter = async (classId: string, token: string) => {
    const student = await createStudent(tenant.subSchoolId);
    await createEnrollment(student.id, classId);
    const period = await createAcademicPeriod(tenant.subSchoolId);
    return request(app).post('/api/grades').set('Authorization', token).send({
      subSchoolId: tenant.subSchoolId,
      studentId: student.id,
      courseId: maths.id,
      classId,
      academicPeriodId: period.id,
      gradeType: 'homework',
      score: 14,
    });
  };

  beforeEach(async () => {
    tenant = await createTenant();
    director = session(tenant, (await createUser('director')).id, 'director');
    sixA = await createClass(tenant.subSchoolId);
    sixB = await createClass(tenant.subSchoolId);
    maths = await createCourse(tenant.subSchoolId);
    paul = await createTeacherIn(tenant.subSchoolId);
    marie = await createTeacherIn(tenant.subSchoolId);
    // Paul is the teacher of the subject for the whole school, as before this change.
    await db.update(courses).set({ teacherId: paul.teacher.id }).where(eq(courses.id, maths.id));
    for (const klass of [sixA, sixB]) {
      await request(app)
        .put(path(klass.id, maths.id))
        .set('Authorization', director)
        .send({})
        .expect(200);
    }
  });

  describe('naming the teacher of a subject in a class', () => {
    it('shows the teacher of the subject until the class names its own', async () => {
      const row = await rowOf(sixA.id);
      expect(row.teacherId).toBeNull();
      expect(row.courseTeacherId).toBe(paul.teacher.id);
    });

    it('keeps two teachers for the same subject in two classes', async () => {
      await assign(sixA.id, marie.teacher.id).expect(200);

      const a = await rowOf(sixA.id);
      const b = await rowOf(sixB.id);
      expect(a.teacherId).toBe(marie.teacher.id);
      expect(a.teacherName).toContain(marie.teacher.lastName);
      expect(b.teacherId).toBeNull();
    });

    it('goes back to the teacher of the subject when the class lets go of its own', async () => {
      await assign(sixA.id, marie.teacher.id).expect(200);
      await assign(sixA.id, null).expect(200);

      expect((await rowOf(sixA.id)).teacherId).toBeNull();
    });

    it('leaves the teacher alone when only the coefficient is set', async () => {
      await assign(sixA.id, marie.teacher.id).expect(200);
      await request(app)
        .put(path(sixA.id, maths.id))
        .set('Authorization', director)
        .send({ coefficient: 4 })
        .expect(200);

      expect((await rowOf(sixA.id)).teacherId).toBe(marie.teacher.id);
    });

    it('refuses a teacher who does not work in the school', async () => {
      const stranger = await createTeacherIn((await createTenant()).subSchoolId);
      await assign(sixA.id, stranger.teacher.id).expect(404);
    });

    it('is for the director and the admin only', async () => {
      const token = session(tenant, paul.user.id, 'teacher');
      await assign(sixA.id, marie.teacher.id, token).expect(403);
    });
  });

  describe('who may enter the grades', () => {
    beforeEach(async () => {
      await assign(sixA.id, marie.teacher.id).expect(200);
    });

    it('lets the teacher of the class enter, and not the teacher of the subject', async () => {
      expect((await enter(sixA.id, session(tenant, marie.user.id, 'teacher'))).status).toBe(201);
      expect((await enter(sixA.id, session(tenant, paul.user.id, 'teacher'))).status).toBe(403);
    });

    it('keeps the teacher of the subject for the classes that did not name their own', async () => {
      expect((await enter(sixB.id, session(tenant, paul.user.id, 'teacher'))).status).toBe(201);
      expect((await enter(sixB.id, session(tenant, marie.user.id, 'teacher'))).status).toBe(403);
    });

    it('lists to a teacher the grades of their classes only', async () => {
      expect((await enter(sixA.id, session(tenant, marie.user.id, 'teacher'))).status).toBe(201);
      expect((await enter(sixB.id, session(tenant, paul.user.id, 'teacher'))).status).toBe(201);

      const read = async (userId: string) =>
        (
          await request(app)
            .get(`/api/grades?subSchoolId=${tenant.subSchoolId}`)
            .set('Authorization', session(tenant, userId, 'teacher'))
            .expect(200)
        ).body.data as { classId: string }[];

      expect((await read(marie.user.id)).map((g) => g.classId)).toEqual([sixA.id]);
      expect((await read(paul.user.id)).map((g) => g.classId)).toEqual([sixB.id]);
    });

    it("writes an exam's grades for the teacher of the class when a director enters them", async () => {
      const student = await createStudent(tenant.subSchoolId);
      const period = await createAcademicPeriod(tenant.subSchoolId);
      const [exam] = await db
        .insert(exams)
        .values({
          title: 'Contrôle',
          courseId: maths.id,
          classId: sixA.id,
          subSchoolId: tenant.subSchoolId,
          academicPeriodId: period.id,
          examDate: new Date('2026-11-10'),
        })
        .returning();

      await request(app)
        .post('/api/exams/results/bulk')
        .set('Authorization', director)
        .send({ examId: exam.id, results: [{ studentId: student.id, score: 15 }] })
        .expect(200);

      const [grade] = await db.select().from(grades).where(eq(grades.examId, exam.id));
      expect(grade?.teacherId).toBe(marie.teacher.id);
    });
  });

  it('counts the teacher of a subject among those of the class', async () => {
    await assign(sixA.id, marie.teacher.id).expect(200);
    const res = await request(app)
      .get(`/api/classes?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', director)
      .expect(200);
    const teachersOf = (id: string) =>
      (res.body.data as { id: string; teacher: string[] }[]).find((c) => c.id === id)?.teacher;

    expect(teachersOf(sixA.id)).toEqual([`${marie.teacher.firstName} ${marie.teacher.lastName}`]);
    expect(teachersOf(sixB.id)).toEqual([`${paul.teacher.firstName} ${paul.teacher.lastName}`]);
  });
});
