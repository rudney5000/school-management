import request from 'supertest';
import { eq } from 'drizzle-orm';
import { describe, expect, it, beforeEach } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { classCourses, courses, enrollments } from '@/db/schema';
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
  createWorker,
  linkParentToStudent,
  type Tenant,
} from '../setup/factories';

const app = createApp();

type Role = 'director' | 'admin' | 'secretary' | 'teacher' | 'student' | 'parent';

describe('the announcements of classes', () => {
  let tenant: Tenant;
  let sixA: { id: string; name: string };
  let sixB: { id: string; name: string };
  let director: { id: string; token: string };
  let secretary: { id: string; token: string };
  let paul: { id: string; token: string };
  let marie: { id: string; token: string };
  let studentA: { id: string; token: string };
  let studentB: { id: string; token: string };
  let parentA: { id: string; token: string };
  let outsider: { id: string; token: string };

  const session = (userId: string, role: Role, t: Tenant = tenant) => ({
    id: userId,
    token: bearer({ id: userId, role, schoolId: t.schoolId, subSchoolId: t.subSchoolId }),
  });
  const staffOf = async (role: 'director' | 'secretary') => {
    const worker = await createWorker(tenant.subSchoolId);
    return session((await createUser(role, { workerId: worker.id })).id, role);
  };
  /** A teacher who teaches maths in `klass`. */
  const teacherOf = async (klass: { id: string }) => {
    const { teacher, user } = await createTeacherIn(tenant.subSchoolId);
    const course = await createCourse(tenant.subSchoolId);
    await db.update(courses).set({ teacherId: teacher.id }).where(eq(courses.id, course.id));
    await db.insert(classCourses).values({ classId: klass.id, courseId: course.id });
    return session(user.id, 'teacher');
  };
  const studentIn = async (klass: { id: string }) => {
    const student = await createStudent(tenant.subSchoolId);
    await createEnrollment(student.id, klass.id);
    return {
      student,
      ...session((await createUser('student', { studentId: student.id })).id, 'student'),
    };
  };

  const publish = (who: { token: string }, body: object) =>
    request(app).post('/api/announcements').set('Authorization', who.token).send(body);
  const read = async (who: { token: string }) =>
    (await request(app).get('/api/announcements').set('Authorization', who.token).expect(200)).body
      .data as { id: string; title: string; classes: { id: string }[]; author: string }[];
  const inbox = async (who: { token: string }) =>
    (await request(app).get('/api/notifications').set('Authorization', who.token).expect(200)).body
      .data as { unread: number; items: { type: string; params: Record<string, string> }[] };

  beforeEach(async () => {
    tenant = await createTenant();
    sixA = await createClass(tenant.subSchoolId);
    sixB = await createClass(tenant.subSchoolId);
    director = await staffOf('director');
    secretary = await staffOf('secretary');
    paul = await teacherOf(sixA);
    marie = await teacherOf(sixB);
    const a = await studentIn(sixA);
    studentA = a;
    studentB = await studentIn(sixB);
    const parent = await createParent(tenant.subSchoolId);
    await linkParentToStudent(parent.id, a.student.id);
    parentA = session((await createUser('parent', { parentId: parent.id })).id, 'parent');
    const other = await createTenant();
    outsider = session((await createUser('student')).id, 'student', other);
  });

  describe('publishing', () => {
    it('lets a teacher write to their own classes', async () => {
      await publish(paul, { title: 'Devoir', body: 'Pour lundi', classIds: [sixA.id] }).expect(201);
    });

    it('refuses a teacher a class they do not teach, and the whole school', async () => {
      await publish(paul, { title: 'Devoir', body: 'x', classIds: [sixB.id] }).expect(403);
      await publish(paul, { title: 'Devoir', body: 'x', classIds: [sixA.id, sixB.id] }).expect(403);
      await publish(paul, { title: 'Devoir', body: 'x', classIds: [] }).expect(403);
    });

    it('lets the direction and the secretary write to any class or to the whole school', async () => {
      await publish(director, { title: 'Rentrée', body: 'x', classIds: [] }).expect(201);
      await publish(secretary, {
        title: 'Réunion',
        body: 'x',
        classIds: [sixA.id, sixB.id],
      }).expect(201);
    });

    it('refuses a class of another school', async () => {
      const other = await createTenant();
      const foreign = await createClass(other.subSchoolId);
      await publish(director, { title: 'x y z', body: 'x', classIds: [foreign.id] }).expect(404);
    });

    it('is not for students and parents', async () => {
      await publish(studentA, { title: 'Salut', body: 'x', classIds: [sixA.id] }).expect(403);
      await publish(parentA, { title: 'Salut', body: 'x', classIds: [sixA.id] }).expect(403);
    });

    it('needs a title and a text', async () => {
      await publish(director, { title: '', body: 'x', classIds: [] }).expect(400);
      await publish(director, { title: 'Titre', body: '  ', classIds: [] }).expect(400);
    });
  });

  describe('the audiences an author may choose', () => {
    const audiences = async (who: { token: string }) =>
      (
        await request(app)
          .get('/api/announcements/audiences')
          .set('Authorization', who.token)
          .expect(200)
      ).body.data as { wholeSchool: boolean; classes: { id: string }[] };

    it('gives the direction every class and the whole school', async () => {
      const result = await audiences(director);
      expect(result.wholeSchool).toBe(true);
      expect(result.classes.map((c) => c.id).sort()).toEqual([sixA.id, sixB.id].sort());
    });

    it('gives a teacher only the classes they teach', async () => {
      const result = await audiences(paul);
      expect(result.wholeSchool).toBe(false);
      expect(result.classes.map((c) => c.id)).toEqual([sixA.id]);
    });

    it('is not for students', async () => {
      await request(app)
        .get('/api/announcements/audiences')
        .set('Authorization', studentA.token)
        .expect(403);
    });
  });

  describe('reading', () => {
    beforeEach(async () => {
      await publish(paul, { title: 'Pour A', body: 'x', classIds: [sixA.id] }).expect(201);
      await publish(marie, { title: 'Pour B', body: 'x', classIds: [sixB.id] }).expect(201);
      await publish(director, { title: 'Pour tous', body: 'x', classIds: [] }).expect(201);
    });

    const titles = async (who: { token: string }) => (await read(who)).map((a) => a.title).sort();

    it("shows a student and a parent the school's and their class's, not another class's", async () => {
      expect(await titles(studentA)).toEqual(['Pour A', 'Pour tous']);
      expect(await titles(studentB)).toEqual(['Pour B', 'Pour tous']);
      expect(await titles(parentA)).toEqual(['Pour A', 'Pour tous']);
    });

    it("shows a teacher the school's, their classes', and their own", async () => {
      expect(await titles(paul)).toEqual(['Pour A', 'Pour tous']);
      expect(await titles(marie)).toEqual(['Pour B', 'Pour tous']);
    });

    it('shows the direction and the secretary everything of the school', async () => {
      expect(await titles(director)).toEqual(['Pour A', 'Pour B', 'Pour tous']);
      expect(await titles(secretary)).toEqual(['Pour A', 'Pour B', 'Pour tous']);
    });

    it('shows nothing of another school', async () => {
      expect(await titles(outsider)).toEqual([]);
    });

    it('names the classes and the author, the newest first', async () => {
      const [first] = await read(director);
      expect(first?.title).toBe('Pour tous');
      expect(first?.classes).toEqual([]);
      const forA = (await read(director)).find((a) => a.title === 'Pour A')!;
      expect(forA.classes.map((c) => c.id)).toEqual([sixA.id]);
      expect(forA.author).toBeTruthy();
    });

    it('follows a student to the class they are in now', async () => {
      const moved = await studentIn(sixA);
      expect(await titles(moved)).toEqual(['Pour A', 'Pour tous']);
      const next = new Date().getFullYear() + 1;
      await db.insert(enrollments).values({
        studentId: moved.student.id,
        classId: sixB.id,
        schoolYear: `${next}-${next + 1}`,
      });
      // Enrolled for next year only: still in the class of this year.
      expect(await titles(moved)).toEqual(['Pour A', 'Pour tous']);
    });
  });

  describe('deleting', () => {
    it('lets the author and the direction delete, and no one else', async () => {
      const made = async (who: { token: string }) =>
        (await publish(who, { title: 'À voir', body: 'x', classIds: [sixA.id] }).expect(201)).body
          .data.id as string;
      const remove = (who: { token: string }, id: string) =>
        request(app).delete(`/api/announcements/${id}`).set('Authorization', who.token);

      const id = await made(paul);
      await remove(marie, id).expect(403);
      await remove(studentA, id).expect(403);
      await remove(paul, id).expect(204);

      const second = await made(paul);
      await remove(director, second).expect(204);
      expect(await read(director)).toEqual([]);
    });

    it("does not reach another school's announcement", async () => {
      const id = (await publish(director, { title: 'Privé', body: 'x', classIds: [] }).expect(201))
        .body.data.id as string;
      const other = await createTenant();
      const stranger = await staffOf2(other);
      await request(app)
        .delete(`/api/announcements/${id}`)
        .set('Authorization', stranger.token)
        .expect(404);
    });
  });

  describe('the notification', () => {
    it('tells the students and the parents of the classes, not the author nor other classes', async () => {
      await publish(paul, { title: 'Sortie', body: 'x', classIds: [sixA.id] }).expect(201);

      for (const who of [studentA, parentA]) {
        const mine = await inbox(who);
        expect(mine.unread).toBe(1);
        expect(mine.items[0]?.type).toBe('announcement_published');
        expect(mine.items[0]?.params.title).toBe('Sortie');
      }
      expect((await inbox(studentB)).unread).toBe(0);
      expect((await inbox(paul)).unread).toBe(0);
    });

    it('tells the whole school, teachers included, for an announcement to all', async () => {
      await publish(director, { title: 'Rentrée', body: 'x', classIds: [] }).expect(201);

      for (const who of [studentA, studentB, parentA, paul, marie]) {
        expect((await inbox(who)).unread).toBe(1);
      }
      expect((await inbox(director)).unread).toBe(0);
      expect((await inbox(outsider)).unread).toBe(0);
    });
  });
});

async function staffOf2(t: Tenant) {
  const worker = await createWorker(t.subSchoolId);
  const user = await createUser('director', { workerId: worker.id });
  return {
    id: user.id,
    token: bearer({
      id: user.id,
      role: 'director',
      schoolId: t.schoolId,
      subSchoolId: t.subSchoolId,
    }),
  };
}
