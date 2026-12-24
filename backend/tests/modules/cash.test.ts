import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { payments } from '@/db/schema';
import { bearer } from '../setup/auth';
import { createStudent, createTenant, createUser, type Tenant } from '../setup/factories';

const app = createApp();

type Role = 'admin' | 'director' | 'secretary' | 'teacher' | 'parent' | 'student';

async function tokenFor(tenant: Tenant, role: Role) {
  const user = await createUser(role);
  return bearer({
    id: user.id,
    role,
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
}

describe('cash and expenses', () => {
  let tenant: Tenant;
  let secretary: string;
  let director: string;
  let admin: string;

  const spend = (token: string, body: object) =>
    request(app)
      .post('/api/cash/expenses')
      .set('Authorization', token)
      .send({
        expenseDate: '2026-12-10',
        category: 'SUPPLIES',
        label: 'Craies et cahiers',
        amount: 25000,
        ...body,
      });
  const expensesOf = async (query = '', token = secretary) =>
    (await request(app).get(`/api/cash/expenses${query}`).set('Authorization', token).expect(200))
      .body.data as Array<{ id: string; label: string; amount: number; category: string }>;
  const journal = (query: string, token = secretary) =>
    request(app).get(`/api/cash/journal${query}`).set('Authorization', token);
  const receive = async (
    amount: string,
    day: string,
    method: 'CASH' | 'MOBILE_MONEY' | 'BANK_TRANSFER' | 'OTHER' | null,
    status: 'PAID' | 'PENDING' | 'REFUNDED' = 'PAID',
    forTenant = tenant,
  ) => {
    const student = await createStudent(forTenant.subSchoolId);
    await db.insert(payments).values({
      studentId: student.id,
      amount,
      type: 'TUITION',
      status,
      method,
      paymentDate: new Date(`${day}T12:00:00Z`),
    });
  };

  beforeEach(async () => {
    tenant = await createTenant();
    secretary = await tokenFor(tenant, 'secretary');
    director = await tokenFor(tenant, 'director');
    admin = await tokenFor(tenant, 'admin');
  });

  describe('recording an expense', () => {
    it('records it and lists it, newest day first', async () => {
      const res = await spend(secretary, {}).expect(201);
      await spend(secretary, {
        expenseDate: '2026-12-12',
        label: 'Facture d’eau',
        category: 'UTILITIES',
        amount: 18000.5,
      }).expect(201);

      expect(res.body.data).toMatchObject({
        category: 'SUPPLIES',
        label: 'Craies et cahiers',
        amount: 25000,
        method: 'CASH',
      });
      const list = await expensesOf();
      expect(list.map((e) => [e.label, e.amount])).toEqual([
        ['Facture d’eau', 18000.5],
        ['Craies et cahiers', 25000],
      ]);
    });

    it('takes today when no date is given', async () => {
      const res = await request(app)
        .post('/api/cash/expenses')
        .set('Authorization', secretary)
        .send({ category: 'OTHER', label: 'Divers', amount: 1000 })
        .expect(201);

      expect(res.body.data.expenseDate).toBe(new Date().toISOString().slice(0, 10));
    });

    it('refuses what is not an expense', async () => {
      await spend(secretary, { amount: 0 }).expect(400);
      await spend(secretary, { amount: -5 }).expect(400);
      await spend(secretary, { amount: 10.123 }).expect(400);
      await spend(secretary, { category: 'HOLIDAYS' }).expect(400);
      await spend(secretary, { label: '   ' }).expect(400);
      await spend(secretary, { expenseDate: '2026-02-30' }).expect(400);
      await spend(secretary, { expenseDate: '10/12/2026' }).expect(400);
      await spend(secretary, { method: 'BITCOIN' }).expect(400);
    });

    it('is for the secretary, the director and the admin only', async () => {
      for (const role of ['teacher', 'parent', 'student'] as const) {
        const token = await tokenFor(tenant, role);
        await spend(token, {}).expect(403);
        await request(app).get('/api/cash/expenses').set('Authorization', token).expect(403);
        await journal('?from=2026-12-01&to=2026-12-31', token).expect(403);
      }
      await spend(director, {}).expect(201);
      await spend(admin, {}).expect(201);
      await request(app).get('/api/cash/expenses').expect(401);
    });

    it('filters by day and by category', async () => {
      await spend(secretary, { expenseDate: '2026-12-01', category: 'UTILITIES' }).expect(201);
      await spend(secretary, { expenseDate: '2026-12-10', category: 'SUPPLIES' }).expect(201);
      await spend(secretary, { expenseDate: '2026-12-20', category: 'SUPPLIES' }).expect(201);

      expect(await expensesOf('?from=2026-12-05&to=2026-12-31')).toHaveLength(2);
      expect(await expensesOf('?category=UTILITIES')).toHaveLength(1);
      expect(await expensesOf('?category=SUPPLIES&from=2026-12-15')).toHaveLength(1);
    });
  });

  describe('voiding an expense', () => {
    it('is for the director and the admin, needs a reason, and keeps the line', async () => {
      const id = (await spend(secretary, {}).expect(201)).body.data.id;
      const void_ = (token: string, body: object) =>
        request(app).post(`/api/cash/expenses/${id}/void`).set('Authorization', token).send(body);

      await void_(secretary, { reason: 'Erreur de saisie' }).expect(403);
      await void_(director, {}).expect(400);
      await void_(director, { reason: 'x' }).expect(400);
      await void_(director, { reason: 'Erreur de saisie' }).expect(200);

      expect(await expensesOf()).toHaveLength(0);
      const kept = await expensesOf('?includeVoided=true');
      expect(kept).toHaveLength(1);
      expect(kept[0]).toMatchObject({ voidReason: 'Erreur de saisie' });
      await void_(admin, { reason: 'Encore' }).expect(409);
    });

    it('knows no expense of another school', async () => {
      const other = await createTenant();
      const theirs = await tokenFor(other, 'director');
      const id = (await spend(theirs, {}).expect(201)).body.data.id;

      await request(app)
        .post(`/api/cash/expenses/${id}/void`)
        .set('Authorization', director)
        .send({ reason: 'Pas à moi' })
        .expect(404);
      expect(await expensesOf()).toHaveLength(0);
    });
  });

  describe('the cash journal', () => {
    it('adds up what came in by method and what went out by category, for the period', async () => {
      await receive('100000.00', '2026-12-10', 'CASH');
      await receive('50000.00', '2026-12-10', 'MOBILE_MONEY');
      await receive('20000.00', '2026-12-11', null);
      // Not money received, or not in the period, or not this school's.
      await receive('999.00', '2026-12-10', 'CASH', 'PENDING');
      await receive('888.00', '2026-12-10', 'CASH', 'REFUNDED');
      await receive('777.00', '2026-11-30', 'CASH');
      await receive('666.00', '2026-12-10', 'CASH', 'PAID', await createTenant());
      await spend(secretary, {
        expenseDate: '2026-12-10',
        amount: 25000,
        category: 'SUPPLIES',
      }).expect(201);
      await spend(secretary, {
        expenseDate: '2026-12-11',
        amount: 40000,
        category: 'UTILITIES',
        method: 'BANK_TRANSFER',
      }).expect(201);

      const { body } = await journal('?from=2026-12-01&to=2026-12-31').expect(200);

      expect(body.data.receipts.total).toBe(170000);
      expect(body.data.receipts.byMethod).toMatchObject({
        CASH: 100000,
        MOBILE_MONEY: 50000,
        UNSPECIFIED: 20000,
      });
      expect(body.data.expenses.total).toBe(65000);
      expect(body.data.expenses.byCategory).toMatchObject({ SUPPLIES: 25000, UTILITIES: 40000 });
      expect(body.data.balance).toBe(105000);
    });

    it('does not count a voided expense', async () => {
      const id = (await spend(secretary, { amount: 30000 }).expect(201)).body.data.id;
      await request(app)
        .post(`/api/cash/expenses/${id}/void`)
        .set('Authorization', director)
        .send({ reason: 'Doublon' })
        .expect(200);

      const { body } = await journal('?from=2026-12-01&to=2026-12-31').expect(200);

      expect(body.data.expenses.total).toBe(0);
    });

    it('gives a line for each day that had something, and the balance carried over', async () => {
      await receive('10000.00', '2026-11-20', 'CASH');
      await spend(secretary, { expenseDate: '2026-11-25', amount: 4000 }).expect(201);
      await receive('50000.00', '2026-12-10', 'CASH');
      await spend(secretary, { expenseDate: '2026-12-12', amount: 20000 }).expect(201);

      const { body } = await journal('?from=2026-12-01&to=2026-12-31').expect(200);

      expect(body.data.days).toEqual([
        { date: '2026-12-10', receipts: 50000, expenses: 0, balance: 50000 },
        { date: '2026-12-12', receipts: 0, expenses: 20000, balance: -20000 },
      ]);
      // Before the period: 10 000 came in and 4 000 went out.
      expect(body.data.opening).toBe(6000);
      expect(body.data.closing).toBe(36000);
    });

    it('follows the cash on its own: cash in, cash out, the rest is elsewhere', async () => {
      await receive('100000.00', '2026-12-10', 'CASH');
      await receive('50000.00', '2026-12-10', 'MOBILE_MONEY');
      await spend(secretary, { expenseDate: '2026-12-10', amount: 30000, method: 'CASH' }).expect(
        201,
      );
      await spend(secretary, {
        expenseDate: '2026-12-10',
        amount: 20000,
        method: 'BANK_TRANSFER',
      }).expect(201);

      const { body } = await journal('?from=2026-12-10&to=2026-12-10').expect(200);

      expect(body.data.cash).toEqual({
        opening: 0,
        receipts: 100000,
        expenses: 30000,
        closing: 70000,
      });
      expect(body.data.closing).toBe(100000);
    });

    it('says the currency of the school, and refuses a bad period', async () => {
      const { body } = await journal('?from=2026-12-01&to=2026-12-31').expect(200);
      expect(typeof body.data.currency).toBe('string');

      await journal('').expect(400);
      await journal('?from=2026-12-31&to=2026-12-01').expect(400);
      await journal('?from=2025-01-01&to=2026-12-31').expect(400);
      await journal('?from=2026-12-01').expect(400);
    });
  });
  describe('the export to a spreadsheet', () => {
    const download = (query: string, token = secretary) =>
      request(app)
        .get(`/api/cash/journal/export${query}`)
        .set('Authorization', token)
        .buffer(true)
        .parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => done(null, Buffer.concat(chunks)));
        });

    it('gives the journal and the expenses as a workbook', async () => {
      await receive('100000.00', '2026-12-10', 'CASH');
      await spend(secretary, { expenseDate: '2026-12-10', amount: 25000 }).expect(201);

      const res = await download('?from=2026-12-01&to=2026-12-31&locale=en').expect(200);

      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toContain('caisse-2026-12-01_2026-12-31.xlsx');
      expect(res.body.subarray(0, 2).toString()).toBe('PK');
    });

    it('is for those who follow the cash, and refuses a bad period or language', async () => {
      await download('?from=2026-12-01&to=2026-12-31', await tokenFor(tenant, 'teacher')).expect(
        403,
      );
      await download('?from=2026-12-01&to=2026-12-31&locale=xx').expect(400);
      await download('?from=2026-12-31&to=2026-12-01').expect(400);
      await download('').expect(400);
    });
  });
});
