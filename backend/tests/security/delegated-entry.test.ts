import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { courses, exams, grades, studentAttendances } from '@/db/schema';
import { bearer } from '../setup/auth';
import {
  createAcademicPeriod,
  createClass,
  createCourse,
  createStudent,
  createTeacherIn,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const app = createApp();

/** A director's session: a real account, since entries record who typed them. */
async function directorOf(tenant: Tenant) {
  const worker = await createWorker(tenant.subSchoolId);
  const user = await createUser('director', { workerId: worker.id });
  const auth = bearer({
    id: user.id,
    role: 'director',
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
  return { user, worker, auth };
}

function teacherSession(tenant: Tenant, userId: string) {
  return bearer({
    id: userId,
    role: 'teacher',
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
}

/** What a grade entry needs: a student in a class, a course and a period of the school. */
async function gradeSetting(tenant: Tenant) {
  const student = await createStudent(tenant.subSchoolId);
  const klass = await createClass(tenant.subSchoolId);
  const course = await createCourse(tenant.subSchoolId);
  const period = await createAcademicPeriod(tenant.subSchoolId);
  return {
    student,
    body: {
      subSchoolId: tenant.subSchoolId,
      studentId: student.id,
      courseId: course.id,
      classId: klass.id,
      academicPeriodId: period.id,
      gradeType: 'homework',
      score: 14,
    },
  };
}

/** A regular exam of a course, taught by `teacherId` (or by nobody). */
async function examSetting(tenant: Tenant, teacherId: string | null) {
  const { student, body } = await gradeSetting(tenant);
  await db.update(courses).set({ teacherId }).where(eq(courses.id, body.courseId));
  const [exam] = await db
    .insert(exams)
    .values({
      title: 'Contrôle',
      courseId: body.courseId,
      classId: body.classId,
      subSchoolId: tenant.subSchoolId,
      academicPeriodId: body.academicPeriodId,
      examDate: new Date('2026-11-10'),
    })
    .returning();
  return { exam, results: [{ studentId: student.id, score: 15 }] };
}

describe('delegated entry (ADR-010 D4)', () => {
  let tenant: Tenant;
  let other: Tenant;

  beforeEach(async () => {
    tenant = await createTenant();
    other = await createTenant();
  });

  describe('grades', () => {
    it('records both the director who typed it and the teacher it is for', async () => {
      const director = await directorOf(tenant);
      const { teacher } = await createTeacherIn(tenant.subSchoolId);
      const { body } = await gradeSetting(tenant);

      const response = await request(app)
        .post('/api/grades')
        .set('Authorization', director.auth)
        .send({ ...body, teacherId: teacher.id })
        .expect(201);

      const [row] = await db.select().from(grades).where(eq(grades.id, response.body.data.id));
      expect(row.gradedBy).toBe(director.user.id);
      expect(row.teacherId).toBe(teacher.id);
    });

    it('records a teacher entry for that teacher, without them naming it', async () => {
      const { teacher, user } = await createTeacherIn(tenant.subSchoolId);
      const { body } = await gradeSetting(tenant);

      const response = await request(app)
        .post('/api/grades')
        .set('Authorization', teacherSession(tenant, user.id))
        .send(body)
        .expect(201);

      expect(response.body.data.gradedBy).toBe(user.id);
      expect(response.body.data.teacherId).toBe(teacher.id);
    });

    it("refuses a teacher entering a grade in a colleague's name", async () => {
      const { user } = await createTeacherIn(tenant.subSchoolId);
      const { teacher: colleague } = await createTeacherIn(tenant.subSchoolId);
      const { body } = await gradeSetting(tenant);

      await request(app)
        .post('/api/grades')
        .set('Authorization', teacherSession(tenant, user.id))
        .send({ ...body, teacherId: colleague.id })
        .expect(403);
    });

    it('refuses a director entering for a teacher of another school', async () => {
      const director = await directorOf(tenant);
      const { teacher: outsider } = await createTeacherIn(other.subSchoolId);
      const { body } = await gradeSetting(tenant);

      await request(app)
        .post('/api/grades')
        .set('Authorization', director.auth)
        .send({ ...body, teacherId: outsider.id })
        .expect(404);
    });
  });

  describe('exam results', () => {
    it("records exam grades for the course's teacher", async () => {
      const { teacher, user } = await createTeacherIn(tenant.subSchoolId);
      const { exam, results } = await examSetting(tenant, teacher.id);

      await request(app)
        .post('/api/exams/results/bulk')
        .set('Authorization', teacherSession(tenant, user.id))
        .send({ examId: exam.id, results })
        .expect(200);

      const [row] = await db.select().from(grades).where(eq(grades.examId, exam.id));
      expect(row.gradedBy).toBe(user.id);
      expect(row.teacherId).toBe(teacher.id);
    });

    it("lets a director enter a regular exam's results for the course's teacher", async () => {
      const director = await directorOf(tenant);
      const { teacher } = await createTeacherIn(tenant.subSchoolId);
      const { exam, results } = await examSetting(tenant, teacher.id);

      await request(app)
        .post('/api/exams/results/bulk')
        .set('Authorization', director.auth)
        .send({ examId: exam.id, results })
        .expect(200);

      const [row] = await db.select().from(grades).where(eq(grades.examId, exam.id));
      expect(row.gradedBy).toBe(director.user.id);
      expect(row.teacherId).toBe(teacher.id);
    });

    it('shows the teacher who entered their results, by name', async () => {
      const director = await directorOf(tenant);
      const { teacher, user } = await createTeacherIn(tenant.subSchoolId);
      const { exam, results } = await examSetting(tenant, teacher.id);

      await request(app)
        .post('/api/exams/results/bulk')
        .set('Authorization', director.auth)
        .send({ examId: exam.id, results })
        .expect(200);

      const response = await request(app)
        .get(`/api/exams/${exam.id}/results`)
        .query({ subSchoolId: tenant.subSchoolId })
        .set('Authorization', teacherSession(tenant, user.id))
        .expect(200);

      expect(response.body.data[0]).toMatchObject({
        gradedBy: director.user.id,
        gradedByName: `${director.worker.firstName} ${director.worker.lastName}`,
      });
      expect(response.body.data[0].gradedByName).not.toContain('@');
    });

    it("refuses a teacher entering the results of a colleague's course", async () => {
      const { teacher: owner } = await createTeacherIn(tenant.subSchoolId);
      const { user: colleague } = await createTeacherIn(tenant.subSchoolId);
      const { exam, results } = await examSetting(tenant, owner.id);

      await request(app)
        .post('/api/exams/results/bulk')
        .set('Authorization', teacherSession(tenant, colleague.id))
        .send({ examId: exam.id, results })
        .expect(403);
    });

    it('keeps a course with no teacher open to the teachers of the school', async () => {
      const { user } = await createTeacherIn(tenant.subSchoolId);
      const { exam, results } = await examSetting(tenant, null);

      await request(app)
        .post('/api/exams/results/bulk')
        .set('Authorization', teacherSession(tenant, user.id))
        .send({ examId: exam.id, results })
        .expect(200);
    });
  });

  describe('student attendance', () => {
    it('lets a director record attendance for a teacher, keeping both names', async () => {
      const director = await directorOf(tenant);
      const { teacher } = await createTeacherIn(tenant.subSchoolId);
      const student = await createStudent(tenant.subSchoolId);

      const response = await request(app)
        .post('/api/attendances/students')
        .set('Authorization', director.auth)
        .send({
          subSchoolId: tenant.subSchoolId,
          studentId: student.id,
          teacherId: teacher.id,
          date: '2026-11-02',
          status: 'ABSENT',
        })
        .expect(201);

      const [row] = await db
        .select()
        .from(studentAttendances)
        .where(eq(studentAttendances.id, response.body.data.id));
      expect(row.recordedBy).toBe(director.user.id);
      expect(row.teacherId).toBe(teacher.id);
    });

    it('forces a teacher bulk entry onto that teacher, and refuses a colleague', async () => {
      const { teacher, user } = await createTeacherIn(tenant.subSchoolId);
      const { teacher: colleague } = await createTeacherIn(tenant.subSchoolId);
      const student = await createStudent(tenant.subSchoolId);
      const session = teacherSession(tenant, user.id);
      const entry = { subSchoolId: tenant.subSchoolId, date: '2026-11-03' };

      const ok = await request(app)
        .post('/api/attendances/students/bulk')
        .set('Authorization', session)
        .send({ ...entry, records: [{ studentId: student.id, status: 'PRESENT' }] })
        .expect(201);
      expect(ok.body.data[0].teacherId).toBe(teacher.id);
      expect(ok.body.data[0].recordedBy).toBe(user.id);

      await request(app)
        .post('/api/attendances/students/bulk')
        .set('Authorization', session)
        .send({
          ...entry,
          records: [{ studentId: student.id, status: 'LATE', teacherId: colleague.id }],
        })
        .expect(403);
    });

    it('refuses attendance written into another school', async () => {
      const director = await directorOf(tenant);
      const theirStudent = await createStudent(other.subSchoolId);

      await request(app)
        .post('/api/attendances/students')
        .set('Authorization', director.auth)
        .send({
          subSchoolId: other.subSchoolId,
          studentId: theirStudent.id,
          date: '2026-11-04',
          status: 'ABSENT',
        })
        .expect(403);
    });

    it('refuses attendance about a student of another school', async () => {
      const director = await directorOf(tenant);
      const theirStudent = await createStudent(other.subSchoolId);

      await request(app)
        .post('/api/attendances/students')
        .set('Authorization', director.auth)
        .send({
          subSchoolId: tenant.subSchoolId,
          studentId: theirStudent.id,
          date: '2026-11-05',
          status: 'ABSENT',
        })
        .expect(404);
    });
  });
});
