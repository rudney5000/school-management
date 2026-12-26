import request from 'supertest';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { teacherSchools } from '@/db/schema';
import { configureDocuments } from '@/modules/documents/documents.module';
import {
  MemoryFiles,
  classWithGrades,
  directorOf,
  issueBody,
  publishedStarter,
} from '../setup/documents';
import {
  createClass,
  createEnrollment,
  createStudent,
  createTeacherIn,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const app = createApp();

/** A status that fails with what the server said, so a refusal can be told from a bad request. */
const status = (code: number) => (res: request.Response) => {
  if (res.status !== code) {
    throw new Error(
      `expected ${code}, got ${res.status}: ${JSON.stringify(res.body).slice(0, 200)}`,
    );
  }
};

beforeEach(() => {
  configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
});
afterAll(() => configureDocuments({}));

type Role = 'treasurer' | 'secretary' | 'director' | 'admin' | 'teacher';

/** Signs in through the API, so the token carries what the server resolves. */
async function signIn(tenant: Tenant, role: Role) {
  const worker = await createWorker(tenant.subSchoolId);
  const user = await createUser(role, { workerId: worker.id });
  const res = await request(app)
    .post('/api/auth/login')
    .send({ identifier: user.email, password: 'password123' })
    .expect(status(200));
  return `Bearer ${res.body.data.accessToken}`;
}

describe('the treasurer', () => {
  let tenant: Tenant;
  let treasurer: string;
  let director: string;
  let klass: { id: string };
  let student: { id: string };

  const as = (token: string) => ({
    get: (url: string) => request(app).get(url).set('Authorization', token),
    post: (url: string) => request(app).post(url).set('Authorization', token),
    patch: (url: string) => request(app).patch(url).set('Authorization', token),
    put: (url: string) => request(app).put(url).set('Authorization', token),
    delete: (url: string) => request(app).delete(url).set('Authorization', token),
  });

  beforeEach(async () => {
    tenant = await createTenant();
    treasurer = await signIn(tenant, 'treasurer');
    director = await signIn(tenant, 'director');
    klass = await createClass(tenant.subSchoolId);
    student = await createStudent(tenant.subSchoolId);
    await createEnrollment(student.id, klass.id);
  });

  it('is the account of a staff member, tied to its campus', async () => {
    const me = await as(treasurer).get('/api/auth/me').expect(status(200));
    expect(me.body.data).toMatchObject({ role: 'treasurer', subSchoolId: tenant.subSchoolId });
  });

  it('sets the fees, takes a payment, cancels it and reads the account', async () => {
    const item = await as(treasurer)
      .post(`/api/fees/classes/${klass.id}/items`)
      .send({ label: 'Scolarité', amount: 100000, frequency: 'YEARLY' })
      .expect(status(201));
    await as(treasurer)
      .patch(`/api/fees/items/${item.body.data.id}`)
      .send({ amount: 120000 })
      .expect(status(200));

    const paid = await as(treasurer)
      .post(`/api/fees/students/${student.id}/payments`)
      .send({ months: ['YEAR'], amount: 50000, method: 'CASH' })
      .expect(status(201));
    await as(treasurer).get(`/api/fees/students/${student.id}`).expect(status(200));
    await as(treasurer).get(`/api/fees/classes/${klass.id}`).expect(status(200));
    await as(treasurer).get('/api/fees/search?q=a').expect(status(200));

    await as(treasurer)
      .post(`/api/fees/payments/${paid.body.data.receiptId}/cancel`)
      .expect(status(204));
    await as(treasurer).delete(`/api/fees/items/${item.body.data.id}`).expect(status(204));
  });

  it('keeps the cash: writes down an expense, reads the journal, voids a line', async () => {
    const expense = await as(treasurer)
      .post('/api/cash/expenses')
      .send({ label: 'Craie', amount: 5000, category: 'SUPPLIES', method: 'CASH' })
      .expect(status(201));
    await as(treasurer).get('/api/cash/expenses').expect(status(200));
    await as(treasurer).get('/api/cash/journal?from=2026-01-01&to=2026-12-31').expect(status(200));
    await as(treasurer)
      .get('/api/cash/journal/export?from=2026-01-01&to=2026-12-31')
      .expect(status(200));
    await as(treasurer)
      .post(`/api/cash/expenses/${expense.body.data.id}/void`)
      .send({ reason: 'Erreur de saisie' })
      .expect(status(200));
  });

  it('runs the payroll and issues the pay slip, and only that kind of document', async () => {
    const { teacher } = await createTeacherIn(tenant.subSchoolId);
    await db
      .update(teacherSchools)
      .set({ salary: '450000.00' })
      .where(eq(teacherSchools.teacherId, teacher.id));

    const head = await directorOf(tenant);
    const template = await request(app)
      .post('/api/documents/templates')
      .set('Authorization', head)
      .send({ documentType: 'payslip', name: 'Fiche de paie', starter: 'payslip' })
      .expect(status(201));
    await request(app)
      .post(`/api/documents/templates/${template.body.data.id}/publish`)
      .set('Authorization', head)
      .send({ note: 'v1' })
      .expect(status(201));
    await request(app)
      .post(`/api/documents/templates/${template.body.data.id}/delegation`)
      .set('Authorization', head)
      .send({ delegable: true })
      .expect(status(200));

    await as(treasurer)
      .post('/api/payroll/generate')
      .send({ month: '2026-12' })
      .expect(status(201));
    const lines = (await as(treasurer).get('/api/payroll?month=2026-12').expect(status(200))).body
      .data.lines as Array<{ id: string }>;
    await as(treasurer)
      .post(`/api/payroll/${lines[0]!.id}/pay`)
      .send({ method: 'BANK_TRANSFER', paymentDate: '2026-12-20' })
      .expect(status(200));

    const slip = await as(treasurer)
      .post('/api/documents/issued')
      .send({
        type: 'payslip',
        subSchoolId: tenant.subSchoolId,
        params: { payrollId: lines[0]!.id },
      })
      .expect(status(201));
    // It is signed by delegation, with the title of the treasurer.
    await as(treasurer).get(`/api/documents/issued/${slip.body.data.id}/pdf`).expect(status(200));
    const listed = await as(treasurer).get('/api/documents/issued').expect(status(200));
    expect(listed.body.data.map((d: { id: string }) => d.id)).toEqual([slip.body.data.id]);
    await as(treasurer)
      .post(`/api/documents/issued/${slip.body.data.id}/revoke`)
      .send({ reason: 'Montant erroné' })
      .expect(status(200));

    // A secretary still never reads a pay.
    const secretary = await signIn(tenant, 'secretary');
    await as(secretary).get(`/api/documents/issued/${slip.body.data.id}`).expect(status(404));
  });

  it('never works on a report card, a certificate or a template', async () => {
    const data = await classWithGrades(tenant);
    const template = await publishedStarter(await directorOf(tenant));
    const issued = await as(director)
      .post('/api/documents/issued')
      .send(issueBody(data))
      .expect(status(201));

    await as(treasurer).post('/api/documents/issued').send(issueBody(data)).expect(status(403));
    await as(treasurer).post('/api/documents/preview').send(issueBody(data)).expect(status(403));
    await as(treasurer).get('/api/documents/issued?documentType=bulletin').expect(status(403));
    // Listed without a type, the report card of the director is not among them.
    const listed = await as(treasurer).get('/api/documents/issued').expect(status(200));
    expect(listed.body.data).toEqual([]);
    await as(treasurer).get(`/api/documents/issued/${issued.body.data.id}`).expect(status(404));
    await as(treasurer).get(`/api/documents/issued/${issued.body.data.id}/pdf`).expect(status(404));
    await as(treasurer)
      .post(`/api/documents/issued/${issued.body.data.id}/revoke`)
      .send({ reason: 'Intrus' })
      .expect(status(404));

    await as(treasurer).get('/api/documents/templates').expect(status(403));
    await as(treasurer).post(`/api/documents/templates/${template.id}/archive`).expect(status(403));
  });

  it('reads the fee figures, and nothing else of the statistics', async () => {
    await as(treasurer).get('/api/statistics/fees?year=2026-2027').expect(status(200));
    await as(treasurer).get('/api/statistics/fees/export?year=2026-2027').expect(status(200));
    for (const path of ['enrollment', 'attendance', 'results', 'teachers']) {
      await as(treasurer).get(`/api/statistics/${path}?year=2026-2027`).expect(status(403));
    }
    await as(treasurer).get('/api/group/overview').expect(status(403));
  });

  it('does not reach the people of the school, the grades or the platform', async () => {
    await as(treasurer).get('/api/students').expect(status(403));
    await as(treasurer).get('/api/teachers').expect(status(403));
    await as(treasurer).get('/api/workers').expect(status(403));
    await as(treasurer).get('/api/grades').expect(status(403));
    await as(treasurer).post('/api/currencies').send({}).expect(status(403));
    await as(treasurer).put('/api/currencies/countries/x').send({}).expect(status(403));
    await as(treasurer).post('/api/courses').send({}).expect(status(403));
  });

  it('reads what a staff member needs to work: the campus, the classes, the events', async () => {
    await as(treasurer)
      .get(`/api/sub-schools/${tenant.subSchoolId}?schoolId=${tenant.schoolId}`)
      .expect(status(200));
    await as(treasurer).get(`/api/classes?subSchoolId=${tenant.subSchoolId}`).expect(status(200));
    await as(treasurer).get(`/api/events?subSchoolId=${tenant.subSchoolId}`).expect(status(200));
    await as(treasurer).get('/api/announcements').expect(status(200));
  });

  it('is stopped at its own campus', async () => {
    const other = await createTenant();
    const foreign = await createStudent(other.subSchoolId);
    const res = await as(treasurer).get(`/api/fees/students/${foreign.id}`);
    expect([403, 404]).toContain(res.status);
  });

  describe('its account', () => {
    const create = (token: string, worker: string) =>
      request(app)
        .post('/api/auth/register')
        .set('Authorization', token)
        .send({
          email: `tresor-${worker}@test.local`,
          password: 'password123',
          role: 'treasurer',
          workerId: worker,
        });

    it('is handed out by the direction, never by a secretary or a teacher', async () => {
      const worker = await createWorker(tenant.subSchoolId);
      await create(await signIn(tenant, 'secretary'), worker.id).expect(status(403));
      await create(treasurer, worker.id).expect(status(403));
      await create(director, worker.id).expect(status(201));
    });

    it('may be created by an admin, and signs in with its own role', async () => {
      const worker = await createWorker(tenant.subSchoolId);
      const created = await create(await signIn(tenant, 'admin'), worker.id).expect(status(201));
      expect(created.body.data.role).toBe('treasurer');
      const login = await request(app)
        .post('/api/auth/login')
        .send({ identifier: `tresor-${worker.id}@test.local`, password: 'password123' })
        .expect(status(200));
      const claims = JSON.parse(
        Buffer.from(login.body.data.accessToken.split('.')[1], 'base64url').toString(),
      );
      expect(claims.role).toBe('treasurer');
    });
  });
});
