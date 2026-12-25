import request from 'supertest';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { workers } from '@/db/schema';
import { bearer } from '../setup/auth';
import {
  createClass,
  createEnrollment,
  createParent,
  createStudent,
  createTeacherIn,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const app = createApp();

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/**
 * What a school keeps about money and people, called with its real ids by the director of
 * another school: the cards, the expenses, the pay, the photos, the logo and the colour of a
 * campus, and the contract of a teacher. The owner is served first, so a refusal is not a route
 * that never worked.
 */
describe('the money and the people of another school, by their id', () => {
  let mine: Tenant;
  let theirs: Tenant;
  let owner: string;
  let outsider: string;
  let ids: Record<string, string>;

  const tokenOf = async (tenant: Tenant) =>
    bearer({
      id: (await createUser('director')).id,
      role: 'director',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
  const fill = (path: string) => path.replace(/\{(\w+)\}/g, (_, key: string) => ids[key] ?? key);
  const call = (method: Method, path: string, token: string, body?: object) => {
    const campus = token === owner ? theirs.subSchoolId : mine.subSchoolId;
    const url = `${fill(path)}${path.includes('?') ? '&' : '?'}subSchoolId=${campus}`;
    return request(app)[method](url).set('Authorization', token).send(body);
  };
  const image = (format: 'jpeg' | 'png') =>
    sharp({ create: { width: 200, height: 260, channels: 3, background: '#c33' } })
      .toFormat(format)
      .toBuffer();

  beforeEach(async () => {
    vi.stubEnv('APP_BASE_URL', 'https://app.test');
    mine = await createTenant();
    theirs = await createTenant();
    owner = await tokenOf(theirs);
    outsider = await tokenOf(mine);
    const sub = theirs.subSchoolId;

    const student = await createStudent(sub);
    const klass = await createClass(sub);
    await createEnrollment(student.id, klass.id);
    const parent = await createParent(sub);
    // A photo is the one of an account: the parent signs in.
    await createUser('parent', { parentId: parent.id });
    const { teacher } = await createTeacherIn(sub);
    const worker = await createWorker(sub);
    await db.update(workers).set({ salary: '90000.00' }).where(eq(workers.id, worker.id));

    const card = await request(app)
      .post('/api/cards/issue')
      .set('Authorization', owner)
      .send({ studentIds: [student.id] })
      .expect((res) => expect(res.status, 'card issue').toBeLessThan(300));
    const expense = await request(app)
      .post('/api/cash/expenses')
      .set('Authorization', owner)
      .send({ category: 'SUPPLIES', label: 'Craies', amount: 100 })
      .expect(201);
    await request(app)
      .post('/api/payroll/generate')
      .set('Authorization', owner)
      .send({ month: '2026-12' })
      .expect((res) => expect(res.status, 'payroll opens').toBeLessThan(300));
    const month = await request(app)
      .get('/api/payroll?month=2026-12')
      .set('Authorization', owner)
      .expect(200);
    const lines = month.body.data.lines as { id: string; kind: string }[];

    ids = {
      student: student.id,
      parent: parent.id,
      teacher: teacher.id,
      campus: sub,
      card: card.body.data.cards[0].cardId,
      expense: expense.body.data.id,
      payroll: lines[0]!.id,
      payrollSpare: lines[1]?.id ?? lines[0]!.id,
    };

    for (const kind of ['students', 'parents', 'teachers'] as const) {
      const id = ids[kind.slice(0, -1)]!;
      await request(app)
        .put(`/api/${kind}/${id}/photo?subSchoolId=${sub}`)
        .set('Authorization', owner)
        .type('image/jpeg')
        .send(await image('jpeg'))
        .expect((res) => expect(res.status, `photo of ${kind}`).toBeLessThan(300));
    }
    await request(app)
      .put(`/api/sub-schools/${sub}/logo?subSchoolId=${sub}`)
      .set('Authorization', owner)
      .type('image/png')
      .send(await image('png'))
      .expect((res) => expect(res.status, 'logo').toBeLessThan(300));
  });

  const reads = [
    '/api/students/{student}/photo',
    '/api/parents/{parent}/photo',
    '/api/teachers/{teacher}/photo',
  ];

  it('serves the photos to their school and not to another', async () => {
    const problems: string[] = [];
    for (const path of reads) {
      const own = await call('get', path, owner);
      if (own.status >= 300) {
        problems.push(`GET ${path}: the owner got ${own.status}`);
        continue;
      }
      const foreign = await call('get', path, outsider);
      if (![403, 404].includes(foreign.status)) {
        problems.push(`GET ${path}: another school got ${foreign.status}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('shows the logo to anyone, as it is open as the name of the school', async () => {
    // Public by design: an <img> cannot send a token. What is not public is changing it.
    const res = await request(app).get(`/api/sub-schools/${theirs.subSchoolId}/logo`);
    expect(res.status).toBe(200);
  });

  it('refuses another school every change, and leaves the records as they were', async () => {
    const photo = await image('jpeg');
    const attempts: Array<[Method, string] | [Method, string, object | Buffer]> = [
      ['put', '/api/students/{student}/photo', photo],
      ['put', '/api/parents/{parent}/photo', photo],
      ['put', '/api/teachers/{teacher}/photo', photo],
      ['put', '/api/sub-schools/{campus}/logo', await image('png')],
      ['put', '/api/sub-schools/{campus}/theme', { color: '#0b6e4f' }],
      ['post', '/api/cards/{card}/revoke'],
      ['post', '/api/cash/expenses/{expense}/void', { reason: 'Intrus' }],
      ['patch', '/api/payroll/{payroll}', { bonus: 5000 }],
      ['post', '/api/payroll/{payroll}/pay', {}],
      ['post', '/api/payroll/{payroll}/cancel', { reason: 'Intrus' }],
      ['patch', '/api/teachers/{teacher}/assignment', { weeklyHours: 40 }],
    ];
    const problems: string[] = [];
    for (const [method, path, body] of attempts as [Method, string, (object | Buffer)?][]) {
      const campus = mine.subSchoolId;
      const type = Buffer.isBuffer(body)
        ? path.includes('logo')
          ? 'image/png'
          : 'image/jpeg'
        : '';
      const url = `${fill(path)}?subSchoolId=${campus}`;
      const req = request(app)[method](url).set('Authorization', outsider);
      const res = await (type ? req.type(type).send(body as Buffer) : req.send(body ?? {}));
      if (![403, 404].includes(res.status)) {
        problems.push(
          `${method.toUpperCase()} ${path}: ${res.status} ${JSON.stringify(res.body).slice(0, 90)}`,
        );
      }
    }
    expect(problems).toEqual([]);

    // Nothing was done: the card is valid, the expense counts, the line still waits.
    const card = await request(app).get(`/api/cards/verify/${ids.card}`).expect(200);
    expect(card.body.data.valid ?? card.body.data.status).toBeTruthy();
    const expenses = await call('get', '/api/cash/expenses', owner);
    expect(expenses.body.data).toHaveLength(1);
    const month = await call('get', '/api/payroll?month=2026-12', owner);
    const line = month.body.data.lines.find((l: { id: string }) => l.id === ids.payroll);
    expect(line).toMatchObject({ status: 'PENDING', bonus: 0 });
  });

  it('lists nothing of theirs for another school', async () => {
    const cash = await call('get', '/api/cash/expenses', outsider);
    expect(cash.body.data).toHaveLength(0);
    const pay = await call('get', '/api/payroll?month=2026-12', outsider);
    expect(pay.body.data.lines).toHaveLength(0);
    const journal = await call('get', '/api/cash/journal?from=2026-01-01&to=2026-12-31', outsider);
    expect(journal.body.data.receipts.total + journal.body.data.expenses.total).toBe(0);
  });

  it('answers with its own campus, never the other, when the query names the other', async () => {
    // The token names the campus, and the query string does not override it: what comes back is
    // the outsider's own, which is empty here, and none of the owner's.
    const read = async (path: string) => {
      const res = await request(app)
        .get(`${path}${path.includes('?') ? '&' : '?'}subSchoolId=${theirs.subSchoolId}`)
        .set('Authorization', outsider);
      expect([200, 403, 404], path).toContain(res.status);
      return res.status === 200 ? res.body.data : null;
    };

    expect((await read('/api/cash/expenses')) ?? []).toHaveLength(0);
    expect((await read('/api/payroll?month=2026-12'))?.lines ?? []).toHaveLength(0);
    const journal = await read('/api/cash/journal?from=2026-01-01&to=2026-12-31');
    expect((journal?.expenses.total ?? 0) + (journal?.receipts.total ?? 0)).toBe(0);
    expect((await read('/api/statistics/fees'))?.totals.students ?? 0).toBe(0);
    for (const path of [
      '/api/statistics/fees/export',
      '/api/cash/journal/export?from=2026-01-01&to=2026-12-31',
    ]) {
      await read(path);
    }
  });

  it('shows a school its own and no other in the lists of schools and campuses', async () => {
    for (const path of ['/api/sub-schools', '/api/schools']) {
      const res = await request(app).get(path).set('Authorization', outsider);
      expect(res.status, path).toBeLessThan(500);
      const rows = ((res.body?.data ?? []) as { id: string; schoolId?: string }[]) ?? [];
      const foreign = rows.filter(
        (row) =>
          row.id === theirs.schoolId ||
          row.id === theirs.subSchoolId ||
          row.schoolId === theirs.schoolId,
      );
      expect(foreign, path).toEqual([]);
    }
  });
});
