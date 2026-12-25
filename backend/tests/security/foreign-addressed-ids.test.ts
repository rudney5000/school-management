import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { conversationMembers, conversations, messages } from '@/db/schema';
import { bearer } from '../setup/auth';
import { changes, deletions, filters, messageActions, reads } from './support/address-probes';
import {
  createAcademicPeriod,
  createAdminIn,
  createClass,
  createCourse,
  createEnrollment,
  createParent,
  createPayment,
  createStudent,
  createTeacherIn,
  createTenant,
  createUser,
  createWorker,
  linkParentToStudent,
  type Tenant,
} from '../setup/factories';

const app = createApp();

/**
 * Every route that takes an id in its address, called with the id of a record of another school.
 * The id is real, so a route that does not scope it would answer: what the test wants is a refusal.
 * Each read is also called by the school that owns the record, so a refusal is not a route that
 * never worked for this account.
 */
describe('ids in the address that belong to another school', () => {
  let mine: Tenant;
  let theirs: Tenant;
  let outsider: string;
  let owner: string;
  let member: string;
  let ids: Record<string, string>;

  const tokenOf = (tenant: Tenant, user: { id: string }) =>
    bearer({
      id: user.id,
      role: 'admin',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });

  const idOf = (res: { body: { data?: { id?: string }; id?: string } }) =>
    res.body.data?.id ?? res.body.id ?? '';

  const build = async () => {
    mine = await createTenant();
    theirs = await createTenant();
    outsider = tokenOf(mine, (await createAdminIn(mine.subSchoolId)).user);
    const admin = (await createAdminIn(theirs.subSchoolId)).user;
    owner = tokenOf(theirs, admin);

    const make = async (path: string, body: object, token = owner) => {
      const res = await request(app).post(path).set('Authorization', token).send(body);
      if (res.status >= 300) throw new Error(`${path}: ${res.status} ${JSON.stringify(res.body)}`);
      return idOf(res);
    };
    const sub = theirs.subSchoolId;
    const student = await createStudent(sub);
    const klass = await createClass(sub);
    await createEnrollment(student.id, klass.id);
    const parent = await createParent(sub);
    await linkParentToStudent(parent.id, student.id);
    const course = await createCourse(sub);
    const { teacher } = await createTeacherIn(sub);
    const period = await createAcademicPeriod(sub);
    const payment = await createPayment(student.id);
    const worker = await createWorker(sub);
    const chatUser = await createUser('teacher');
    member = bearer({
      id: chatUser.id,
      role: 'teacher',
      schoolId: theirs.schoolId,
      subSchoolId: theirs.subSchoolId,
    });

    const [conversation] = await db
      .insert(conversations)
      .values({ type: 'group', name: 'Salle', subSchoolId: sub, createdBy: chatUser.id })
      .returning();
    await db
      .insert(conversationMembers)
      .values({ conversationId: conversation.id, userId: chatUser.id });
    const [message] = await db
      .insert(messages)
      .values({ conversationId: conversation.id, senderId: chatUser.id, content: 'Bonjour' })
      .returning();

    ids = {
      student: student.id,
      class: klass.id,
      parent: parent.id,
      course: course.id,
      teacher: teacher.id,
      period: period.id,
      payment: payment.id,
      worker: worker.id,
      conversation: conversation.id,
      message: message.id,
      member: chatUser.id,
      school: theirs.schoolId,
      campus: theirs.subSchoolId,
    };
    ids.ownClass = (await createClass(mine.subSchoolId)).id;
    ids.enrollment = (
      await request(app)
        .get(`/api/enrollments?subSchoolId=${sub}&classId=${klass.id}`)
        .set('Authorization', owner)
    ).body.data?.[0]?.id;
    ids.exam = await make('/api/exams', {
      subSchoolId: sub,
      title: 'Contrôle',
      type: 'quiz',
      courseId: course.id,
      classId: klass.id,
      examDate: '2026-11-10',
    });
    await make('/api/exams/results/bulk', {
      examId: ids.exam,
      results: [{ studentId: student.id, score: 14 }],
    });
    ids.grade = await make('/api/grades', {
      subSchoolId: sub,
      studentId: student.id,
      classId: klass.id,
      courseId: course.id,
      academicPeriodId: period.id,
      gradeType: 'homework',
      score: 12,
    });
    ids.schedule = await make('/api/schedules', {
      subSchoolId: sub,
      classId: klass.id,
      courseId: course.id,
      teacherId: teacher.id,
      dayOfWeek: 'MONDAY',
      startTime: '08:00',
      endTime: '09:00',
      academicYear: '2026-2027',
    });
    ids.event = await make('/api/events', {
      subSchoolId: sub,
      title: 'Réunion',
      type: 'MEETING',
      startDate: '2026-11-10',
    });
    ids.studentAttendance = await make('/api/attendances/students', {
      subSchoolId: sub,
      studentId: student.id,
      classId: klass.id,
      date: '2026-12-01',
      status: 'PRESENT',
    });
    ids.teacherAttendance = await make('/api/attendances/teachers', {
      subSchoolId: sub,
      teacherId: teacher.id,
      date: '2026-12-01',
      status: 'PRESENT',
    });
    ids.announcement = await make('/api/announcements', {
      title: 'Annonce',
      body: 'Bonjour',
      classIds: [klass.id],
    });
    ids.curriculum = await make(`/api/curricula?subSchoolId=${sub}`, {
      title: 'Programme',
      type: 'school',
      courseId: course.id,
      schoolYear: '2026-2027',
      classIds: [klass.id],
    });
    ids.feeItem = await make(`/api/fees/classes/${klass.id}/items`, {
      label: 'Scolarité',
      amount: 100,
      frequency: 'YEARLY',
    });
    const reporter = await createUser('teacher');
    ids.report = await make(
      '/api/reports',
      { category: 'behavior', description: 'Une description assez longue.', isAnonymous: false },
      bearer({
        id: reporter.id,
        role: 'teacher',
        schoolId: theirs.schoolId,
        subSchoolId: theirs.subSchoolId,
      }),
    );
    ids.videoCall = await make(
      `/api/video-calls?subSchoolId=${sub}`,
      { conversationId: conversation.id },
      member,
    );
    ids.liveSession = await make(`/api/live-sessions?subSchoolId=${sub}`, { classId: klass.id });
  };

  const fill = (path: string) => path.replace(/\{(\w+)\}/g, (_, key: string) => ids[key] ?? key);
  const withCampus = (path: string, campus: string) =>
    `${path}${path.includes('?') ? '&' : '?'}subSchoolId=${campus}`;

  it('refuses, to another school, every read by an id of the address', async () => {
    await build();
    const problems: string[] = [];

    const empty = (body: { data?: unknown }) =>
      body.data === undefined ||
      body.data === null ||
      (Array.isArray(body.data) && body.data.length === 0);

    for (const template of reads) {
      const path = fill(template);
      const asOwner = template.startsWith('/api/chats/') ? member : owner;
      const own = await request(app)
        .get(withCampus(path, theirs.subSchoolId))
        .set('Authorization', asOwner);
      if (own.status >= 300 || (template.includes('/results') && empty(own.body))) {
        problems.push(`GET ${template}: the owner got ${own.status} ${JSON.stringify(own.body)}`);
        continue;
      }
      const foreign = await request(app)
        .get(withCampus(path, mine.subSchoolId))
        .set('Authorization', outsider);
      const refused = [403, 404].includes(foreign.status);
      if (!refused && !(foreign.status === 200 && empty(foreign.body))) {
        problems.push(`GET ${template}: another school got ${foreign.status}`);
      }
    }

    expect(problems).toEqual([]);
  }, 180_000);

  it('refuses, to another school, every removal by an id of the address', async () => {
    await build();
    const problems: string[] = [];

    for (const template of deletions) {
      const res = await request(app)
        .delete(withCampus(fill(template), mine.subSchoolId))
        .set('Authorization', outsider);
      if (![403, 404].includes(res.status)) problems.push(`DELETE ${template}: ${res.status}`);
    }

    expect(problems).toEqual([]);
  }, 180_000);

  it('refuses, to someone outside a conversation, what is done to one of its messages', async () => {
    await build();
    const base = `/api/chats/${ids.conversation}/messages/${ids.message}`;
    const problems: string[] = [];
    const attempts = messageActions;

    for (const [method, path, body] of attempts) {
      const verb = method as 'post' | 'delete';
      const res = await request(app)[verb](fill(path)).set('Authorization', outsider).send(body);
      if (![403, 404].includes(res.status))
        problems.push(`${method.toUpperCase()} ${path}: ${res.status}`);
    }
    expect(problems).toEqual([]);

    const own = await request(app).post(`${base}/star`).set('Authorization', member);
    expect(own.status).toBeLessThan(300);
  }, 180_000);

  it('refuses, to another school, every change by an id of the address', async () => {
    await build();
    const problems: string[] = [];

    for (const [method, template, body] of changes) {
      const url = withCampus(fill(template), mine.subSchoolId);
      const call = request(app)[method](url);
      const res = await call
        .set('Authorization', outsider)
        .send(JSON.parse(fill(JSON.stringify(body ?? {}))));
      // Leaving only ends the caller's own participation: nothing of another school's.
      const harmless = template.endsWith('/leave') && res.status === 204;
      if (![403, 404].includes(res.status) && !harmless) {
        problems.push(`${method.toUpperCase()} ${template}: ${res.status}`);
      }
    }

    expect(problems).toEqual([]);
  }, 180_000);

  /** A list filtered by an id of another school: refused, or empty, never its records. */

  it('gives another school nothing from a list filtered by one of our ids', async () => {
    vi.stubEnv('APP_BASE_URL', 'https://app.test');
    await build();
    const problems: string[] = [];

    const emptyForOwner: string[] = [];
    const listed = (body: { data?: unknown }) => {
      const data = body.data ?? [];
      if (Array.isArray(data)) return data.length;
      const page = (data as { data?: unknown }).data;
      return Array.isArray(page) ? page.length : Object.keys(data as object).length;
    };

    for (const template of filters) {
      const own = await request(app)
        .get(withCampus(fill(template), theirs.subSchoolId))
        .set('Authorization', owner);
      // Nothing is issued in this universe: the documents have their own tests.
      const nothingToSee = template.startsWith('/api/documents/issued');
      if (own.status >= 300 || (!nothingToSee && listed(own.body) === 0)) {
        emptyForOwner.push(`${template} ${own.status}`);
      }

      const res = await request(app)
        .get(withCampus(fill(template), mine.subSchoolId))
        .set('Authorization', outsider);
      const body = (res.body?.data ?? []) as unknown;
      // A list, or a page of one: nothing in it.
      const records = Array.isArray(body) ? body : ((body as { data?: unknown[] }).data ?? []);
      const empty = Array.isArray(records) && records.length === 0;
      if (![403, 404].includes(res.status) && !(res.status === 200 && empty)) {
        problems.push(`GET ${template}: ${res.status} ${JSON.stringify(res.body).slice(0, 120)}`);
      }
    }

    expect(emptyForOwner, 'the owner must see something, or the probe proves nothing').toEqual([]);
    expect(problems).toEqual([]);
  }, 180_000);
});
