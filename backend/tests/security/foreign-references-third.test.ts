import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { conversationMembers, conversations } from '@/db/schema';
import { bearer } from '../setup/auth';
import {
  createStudent,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const app = createApp();

const refused = (res: { status: number; body: unknown }, what = '') =>
  expect([403, 404], `${what} ${JSON.stringify(res.body)}`).toContain(res.status);

async function conversationIn(subSchoolId: string, memberIds: string[]): Promise<string> {
  const [conversation] = await db
    .insert(conversations)
    .values({ type: 'group', name: 'Salle', subSchoolId, createdBy: memberIds[0] })
    .returning();
  await db
    .insert(conversationMembers)
    .values(memberIds.map((userId) => ({ conversationId: conversation.id, userId })));
  return conversation.id;
}

/** The calls and the reports point at ids too: the ones of another school are not found. */
describe('calls and reports that point at what belongs to another school', () => {
  let mine: Tenant;
  let theirs: Tenant;

  beforeEach(async () => {
    mine = await createTenant();
    theirs = await createTenant();
  });

  describe('video calls', () => {
    let teacher: { id: string; token: string };

    beforeEach(async () => {
      const user = await createUser('teacher');
      teacher = {
        id: user.id,
        token: bearer({
          id: user.id,
          role: 'teacher',
          schoolId: mine.schoolId,
          subSchoolId: mine.subSchoolId,
        }),
      };
    });

    const open = (token: string, conversationId: string) =>
      request(app)
        .post(`/api/video-calls?subSchoolId=${mine.subSchoolId}`)
        .set('Authorization', token)
        .send({ conversationId });

    it("refuses a call on another school's conversation, even for one of its members", async () => {
      const foreign = await conversationIn(theirs.subSchoolId, [teacher.id]);
      refused(await open(teacher.token, foreign));
    });

    it('refuses a call on a conversation of the campus the caller is not in', async () => {
      const other = await createUser('teacher');
      const room = await conversationIn(mine.subSchoolId, [other.id]);
      refused(await open(teacher.token, room));
    });

    it('opens the call of a conversation the caller belongs to, and shares it', async () => {
      const other = await createUser('teacher');
      const room = await conversationIn(mine.subSchoolId, [teacher.id, other.id]);
      const first = await open(teacher.token, room);
      expect(first.status).toBe(201);
      const again = await open(teacher.token, room);
      expect(again.body.data?.id ?? again.body.id).toBe(first.body.data?.id ?? first.body.id);
    });

    it('does not let someone outside the conversation join its call', async () => {
      const room = await conversationIn(mine.subSchoolId, [teacher.id]);
      const call = await open(teacher.token, room);
      const sessionId = call.body.data?.id ?? call.body.id;
      const outsider = await createUser('teacher');
      const res = await request(app)
        .post(`/api/video-calls/${sessionId}/join?subSchoolId=${mine.subSchoolId}`)
        .set(
          'Authorization',
          bearer({
            id: outsider.id,
            role: 'teacher',
            schoolId: mine.schoolId,
            subSchoolId: mine.subSchoolId,
          }),
        );
      refused(res);
    });
  });

  describe('reports', () => {
    const reportBody = (over: object) => ({
      category: 'behavior',
      description: 'Une description assez longue pour passer.',
      isAnonymous: false,
      ...over,
    });

    it("refuses a report about another school's student", async () => {
      const user = await createUser('teacher');
      const token = bearer({
        id: user.id,
        role: 'teacher',
        schoolId: mine.schoolId,
        subSchoolId: mine.subSchoolId,
      });
      const send = (relatedStudentId: string) =>
        request(app)
          .post('/api/reports')
          .set('Authorization', token)
          .send(reportBody({ relatedStudentId }));

      refused(await send((await createStudent(theirs.subSchoolId)).id));
      expect((await send((await createStudent(mine.subSchoolId)).id)).status).toBe(201);
    });

    it('assigns a report only to someone who handles the reports of the school', async () => {
      const handlerWorker = await createWorker(mine.subSchoolId);
      const handler = await createUser('director', { workerId: handlerWorker.id });
      const foreignWorker = await createWorker(theirs.subSchoolId);
      const foreign = await createUser('director', { workerId: foreignWorker.id });
      const teacher = await createUser('teacher');
      const director = bearer({
        id: handler.id,
        role: 'director',
        schoolId: mine.schoolId,
        subSchoolId: mine.subSchoolId,
      });
      const reporter = bearer({
        id: teacher.id,
        role: 'teacher',
        schoolId: mine.schoolId,
        subSchoolId: mine.subSchoolId,
      });
      const report = await request(app)
        .post('/api/reports')
        .set('Authorization', reporter)
        .send(reportBody({}));
      const id = report.body.data?.id ?? report.body.id;
      const assign = (assignedToId: string) =>
        request(app)
          .patch(`/api/reports/${id}/assign`)
          .set('Authorization', director)
          .send({ assignedToId });

      refused(await assign(foreign.id), 'a director of another school');
      refused(await assign(teacher.id), 'a teacher');
      expect((await assign(handler.id)).status).toBe(200);
    });
  });
});
