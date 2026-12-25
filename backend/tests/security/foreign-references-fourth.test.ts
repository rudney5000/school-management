import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { conversationMembers, conversations, messages } from '@/db/schema';
import { bearer } from '../setup/auth';
import {
  createAcademicPeriod,
  createClass,
  createCourse,
  createEnrollment,
  createParent,
  createStudent,
  createTeacherIn,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

/** The updates, too: what a write changes must stay inside the campus of the account. */
describe('updates that point at what belongs to another school', () => {
  let mine: Tenant;
  let theirs: Tenant;
  let director: string;
  let their: { klass: { id: string }; teacher: { id: string }; student: { id: string } };
  let own: {
    student: { id: string };
    klass: { id: string };
    course: { id: string };
    period: { id: string };
  };

  const send = (method: 'post' | 'patch', path: string, body: object = {}, token = director) => {
    const url = method === 'patch' ? `${path}?subSchoolId=${mine.subSchoolId}` : path;
    return request(app)[method](url).set('Authorization', token).send(body);
  };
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
      klass: await createClass(theirs.subSchoolId),
      teacher: (await createTeacherIn(theirs.subSchoolId)).teacher,
      student: await createStudent(theirs.subSchoolId),
    };
    own = {
      student: await createStudent(mine.subSchoolId),
      klass: await createClass(mine.subSchoolId),
      course: await createCourse(mine.subSchoolId),
      period: await createAcademicPeriod(mine.subSchoolId),
    };
    await createEnrollment(own.student.id, own.klass.id);
  });

  it("refuses to move an attendance mark to another school's class", async () => {
    const mark = await send('post', '/api/attendances/students', {
      subSchoolId: mine.subSchoolId,
      studentId: own.student.id,
      classId: own.klass.id,
      date: '2026-12-01',
      status: 'PRESENT',
    });
    expect(mark.status).toBe(201);
    const id = mark.body.data?.id ?? mark.body.id;
    refused(await send('patch', `/api/attendances/students/${id}`, { classId: their.klass.id }));
    expect(
      (await send('patch', `/api/attendances/students/${id}`, { classId: own.klass.id })).status,
    ).toBe(200);
  });

  it("refuses to move a grade to another school's class", async () => {
    const grade = await send('post', '/api/grades', {
      subSchoolId: mine.subSchoolId,
      studentId: own.student.id,
      classId: own.klass.id,
      courseId: own.course.id,
      academicPeriodId: own.period.id,
      gradeType: 'homework',
      score: 12,
    });
    expect(grade.status).toBe(201);
    const id = grade.body.data?.id ?? grade.body.id;
    refused(await send('patch', `/api/grades/${id}`, { classId: their.klass.id }));
  });

  it('refuses to give a student the parent of another school', async () => {
    const parent = await createParent(theirs.subSchoolId);
    refused(await send('patch', `/api/students/${own.student.id}`, { parentId: parent.id }));
  });

  it("refuses a course taught by another school's teacher, new or changed", async () => {
    refused(
      await send('post', '/api/courses', {
        subSchoolId: mine.subSchoolId,
        name: 'Chimie',
        code: 'CHI',
        teacherId: their.teacher.id,
      }),
    );
    refused(await send('patch', `/api/courses/${own.course.id}`, { teacherId: their.teacher.id }));
  });

  it('keeps an exam editable, and refuses a retake of an exam of another school', async () => {
    const exam = (over: object = {}) =>
      send('post', '/api/exams', {
        subSchoolId: mine.subSchoolId,
        title: 'Contrôle',
        type: 'quiz',
        courseId: own.course.id,
        classId: own.klass.id,
        examDate: '2026-11-10',
        ...over,
      });
    const created = await exam();
    expect(created.status).toBe(201);
    const id = created.body.data?.id ?? created.body.id;

    const renamed = await send('patch', `/api/exams/${id}`, { title: 'Contrôle final' });
    expect(renamed.status).toBe(200);
    expect((renamed.body.data ?? renamed.body).title).toBe('Contrôle final');

    const foreignClass = await createClass(theirs.subSchoolId);
    const foreignCourse = await createCourse(theirs.subSchoolId);
    const foreignExam = (
      await request(app)
        .post('/api/exams')
        .set(
          'Authorization',
          bearer({
            id: (await createUser('director')).id,
            role: 'director',
            schoolId: theirs.schoolId,
            subSchoolId: theirs.subSchoolId,
          }),
        )
        .send({
          subSchoolId: theirs.subSchoolId,
          title: 'Leur examen',
          type: 'quiz',
          courseId: foreignCourse.id,
          classId: foreignClass.id,
          examDate: '2026-11-10',
        })
    ).body;
    const foreignExamId = foreignExam.data?.id ?? foreignExam.id;
    refused(await exam({ retakeOfExamId: foreignExamId }));
    refused(await send('patch', `/api/exams/${id}`, { retakeOfExamId: foreignExamId }));
  });

  it("refuses an exam result for another school's student", async () => {
    const created = await send('post', '/api/exams', {
      subSchoolId: mine.subSchoolId,
      title: 'Contrôle',
      type: 'quiz',
      courseId: own.course.id,
      classId: own.klass.id,
      examDate: '2026-11-10',
    });
    const examId = created.body.data?.id ?? created.body.id;
    const save = (studentId: string) =>
      send('post', '/api/exams/results/bulk', { examId, results: [{ studentId, score: 10 }] });
    refused(await save(their.student.id));
    expect((await save(own.student.id)).status).toBeLessThan(300);
  });

  describe('chat', () => {
    it('does not forward a message of a conversation the sender is not part of', async () => {
      const sender = await createUser('teacher');
      const other = await createUser('teacher');
      const token = bearer({
        id: sender.id,
        role: 'teacher',
        schoolId: mine.schoolId,
        subSchoolId: mine.subSchoolId,
      });
      const room = async (subSchoolId: string, members: string[]) => {
        const [conversation] = await db
          .insert(conversations)
          .values({ type: 'group', name: 'Salle', subSchoolId, createdBy: members[0] })
          .returning();
        await db
          .insert(conversationMembers)
          .values(members.map((userId) => ({ conversationId: conversation.id, userId })));
        return conversation.id;
      };
      const mineRoom = await room(mine.subSchoolId, [sender.id]);
      const secretRoom = await room(theirs.subSchoolId, [other.id]);
      const [secret] = await db
        .insert(messages)
        .values({ conversationId: secretRoom, senderId: other.id, content: 'Confidentiel' })
        .returning();
      const [own] = await db
        .insert(messages)
        .values({ conversationId: mineRoom, senderId: sender.id, content: 'Bonjour' })
        .returning();

      const forward = (messageId: string) =>
        send(
          'post',
          `/api/chats/${mineRoom}/messages/${messageId}/forward`,
          {
            targetConversationId: mineRoom,
          },
          token,
        );
      refused(await forward(secret.id));
      expect((await forward(own.id)).status).toBeLessThan(300);

      const reply = (replyToId: string) =>
        send('post', `/api/chats/${mineRoom}/messages`, { content: 'Re', replyToId }, token);
      refused(await reply(secret.id));
      expect((await reply(own.id)).status).toBeLessThan(300);
    });
  });

  describe('the account of a new parent', () => {
    it('is a parent account, free or already of the campus', async () => {
      const body = (userId: string) => ({
        subSchoolId: mine.subSchoolId,
        userId,
        firstName: 'Marie',
        lastName: 'Kabila',
        email: `p-${userId}@test.local`,
        gender: 'female',
      });
      const foreignParent = await createParent(theirs.subSchoolId);
      const foreignAccount = await createUser('parent', { parentId: foreignParent.id });
      refused(await send('post', '/api/parents', body(foreignAccount.id)), 'foreign account');
      refused(
        await send('post', '/api/parents', body((await createUser('teacher')).id)),
        'a teacher',
      );
      expect(
        (await send('post', '/api/parents', body((await createUser('parent')).id))).status,
      ).toBe(201);
    });
  });
});
