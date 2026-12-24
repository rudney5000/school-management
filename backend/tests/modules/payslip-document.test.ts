import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { subSchools, teacherSchools, workers } from '@/db/schema';
import { configureDocuments } from '@/modules/documents/documents.module';
import { bearer } from '../setup/auth';
import { MemoryFiles } from '../setup/documents';
import {
  createTeacherIn,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const app = createApp();

type Role = 'admin' | 'director' | 'secretary' | 'teacher' | 'parent' | 'student';

beforeEach(() => {
  configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
});
afterAll(() => configureDocuments({}));

async function tokenFor(tenant: Tenant, role: Role) {
  const user = await createUser(role);
  return bearer({
    id: user.id,
    email: user.email ?? undefined,
    role,
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
}

/** A school with the payslip template published, a teacher and a worker with a salary. */
async function school() {
  const tenant = await createTenant();
  const director = await tokenFor(tenant, 'director');
  const created = await request(app)
    .post('/api/documents/templates')
    .set('Authorization', director)
    .send({ documentType: 'payslip', name: 'Fiche de paie', starter: 'payslip' })
    .expect(201);
  await request(app)
    .post(`/api/documents/templates/${created.body.data.id}/publish`)
    .set('Authorization', director)
    .send({ note: 'Première version' })
    .expect(201);
  // The templates installed for a school let the admin issue it; one made by hand is the head's.
  await request(app)
    .post(`/api/documents/templates/${created.body.data.id}/delegation`)
    .set('Authorization', director)
    .send({ delegable: true })
    .expect(200);

  const { teacher } = await createTeacherIn(tenant.subSchoolId);
  await db
    .update(teacherSchools)
    .set({ salary: '450000.00' })
    .where(eq(teacherSchools.teacherId, teacher.id));
  const worker = await createWorker(tenant.subSchoolId);
  await db
    .update(workers)
    .set({ salary: '300000.00', jobTitle: 'Secrétaire' })
    .where(eq(workers.id, worker.id));
  return { tenant, director, teacher, worker };
}

type Line = { id: string; kind: 'teacher' | 'worker' };

describe('the payslip as an issued document', () => {
  let tenant: Tenant;
  let director: string;
  let teacher: Awaited<ReturnType<typeof school>>['teacher'];
  let lines: Line[];

  const payroll = async (path: string, token = director) =>
    request(app).get(`/api/payroll${path}`).set('Authorization', token);
  const lineOf = (kind: 'teacher' | 'worker') => lines.find((l) => l.kind === kind)!;
  const pay = (id: string) =>
    request(app)
      .post(`/api/payroll/${id}/pay`)
      .set('Authorization', director)
      .send({ method: 'BANK_TRANSFER', paymentDate: '2026-12-20' })
      .expect(200);
  const issue = (payrollId: string, token = director) =>
    request(app)
      .post('/api/documents/issued')
      .set('Authorization', token)
      .send({ type: 'payslip', subSchoolId: tenant.subSchoolId, params: { payrollId } });

  beforeEach(async () => {
    ({ tenant, director, teacher } = await school());
    await request(app)
      .post('/api/payroll/generate')
      .set('Authorization', director)
      .send({ month: '2026-12' })
      .expect(201);
    lines = (await payroll('?month=2026-12')).body.data.lines;
  });

  it('is issued for a line that was paid, with what was paid', async () => {
    const line = lineOf('teacher');
    await request(app)
      .patch(`/api/payroll/${line.id}`)
      .set('Authorization', director)
      .send({ bonus: 20000, deduction: 5000, note: 'Heures en plus' })
      .expect(200);
    await pay(line.id);

    const res = await issue(line.id).expect(201);

    const [subSchool] = await db
      .select()
      .from(subSchools)
      .where(eq(subSchools.id, tenant.subSchoolId));
    expect(res.body.data.number).toBe(`${subSchool!.code}-PAY-2026-2027-000001`);
    expect(res.body.data.payload).toMatchObject({
      employee: {
        id: teacher.id,
        fullName: `${teacher.firstName} ${teacher.lastName}`,
        position: 'Enseignant(e)',
      },
      pay: {
        month: '2026-12',
        monthLabel: 'décembre 2026',
        baseAmount: 450000,
        bonus: 20000,
        deduction: 5000,
        net: 465000,
        note: 'Heures en plus',
        paidOn: '2026-12-20',
        methodLabel: 'Virement bancaire',
        schoolYear: '2026-2027',
      },
    });
    expect(res.body.data).toMatchObject({ subjectType: 'payroll', subjectId: line.id });
  });

  it('names the job of a member of staff', async () => {
    const line = lineOf('worker');
    await pay(line.id);

    const res = await issue(line.id).expect(201);

    expect(res.body.data.payload.employee.position).toBe('Secrétaire');
    expect(res.body.data.payload.pay.net).toBe(300000);
  });

  it('gives a PDF that is frozen at issue', async () => {
    const line = lineOf('teacher');
    await pay(line.id);
    const issued = await issue(line.id).expect(201);

    const pdf = await request(app)
      .get(`/api/documents/issued/${issued.body.data.id}/pdf`)
      .set('Authorization', director)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);

    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('is refused for a line that is not paid, and for one that was cancelled', async () => {
    const waiting = lineOf('teacher');
    const refused = await issue(waiting.id).expect(422);
    expect(refused.body.error.code).toBe('INVALID_STATE');

    const cancelled = lineOf('worker');
    await request(app)
      .post(`/api/payroll/${cancelled.id}/cancel`)
      .set('Authorization', director)
      .send({ reason: 'Erreur' })
      .expect(200);
    await issue(cancelled.id).expect(422);
  });

  it('knows no line of another school', async () => {
    const line = lineOf('teacher');
    await pay(line.id);
    const other = await school();

    await request(app)
      .post('/api/documents/issued')
      .set('Authorization', other.director)
      .send({
        type: 'payslip',
        subSchoolId: other.tenant.subSchoolId,
        params: { payrollId: line.id },
      })
      .expect(404);
  });

  describe('a pay is private', () => {
    it('is issued and read by the director and the admin, never by the secretary', async () => {
      const line = lineOf('teacher');
      await pay(line.id);
      const admin = await tokenFor(tenant, 'admin');
      const secretary = await tokenFor(tenant, 'secretary');
      const issued = await issue(line.id).expect(201);
      const id = issued.body.data.id as string;
      const list = (token: string, query = '') =>
        request(app)
          .get(`/api/documents/issued?subSchoolId=${tenant.subSchoolId}${query}`)
          .set('Authorization', token);

      for (const token of [director, admin]) {
        const res = await list(token).expect(200);
        expect(res.body.data.map((d: { id: string }) => d.id)).toContain(id);
        await request(app)
          .get(`/api/documents/issued/${id}`)
          .set('Authorization', token)
          .expect(200);
      }

      const seen = await list(secretary).expect(200);
      expect(seen.body.data.map((d: { id: string }) => d.id)).not.toContain(id);
      await list(secretary, '&documentType=payslip').expect(403);
      await request(app)
        .get(`/api/documents/issued/${id}`)
        .set('Authorization', secretary)
        .expect(404);
      await request(app)
        .get(`/api/documents/issued/${id}/pdf`)
        .set('Authorization', secretary)
        .expect(404);
      await request(app)
        .post(`/api/documents/issued/${id}/revoke`)
        .set('Authorization', secretary)
        .send({ reason: 'Je regarde' })
        .expect(404);
      await issue(line.id, secretary).expect(403);
      // The admin runs the payroll: the admin may give the payslip too, as a delegate.
      await issue(line.id, admin).expect(201);
      await request(app)
        .post('/api/documents/preview')
        .set('Authorization', secretary)
        .send({ type: 'payslip', subSchoolId: tenant.subSchoolId, params: { payrollId: line.id } })
        .expect(403);
    });

    it('does not reach the family of anyone', async () => {
      const line = lineOf('teacher');
      await pay(line.id);
      await issue(line.id).expect(201);

      const parent = await tokenFor(tenant, 'parent');
      const res = await request(app).get('/api/documents/mine').set('Authorization', parent);

      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body.data)).not.toContain('payslip');
    });
  });
});
