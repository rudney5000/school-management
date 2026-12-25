import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { countries, currencies, payments, workers } from '@/db/schema';
import { PayslipCollector } from '@/modules/documents/collectors/payslip.collector';
import { bearer } from '../setup/auth';
import {
  createStudent,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const app = createApp();

/** The cash and the pay in two currencies: each is kept apart, and none is added to another. */
describe('cash and payroll in several currencies', () => {
  let tenant: Tenant;
  let cdf: { id: string };
  let usd: { id: string };
  let treasurer: string;

  const expense = (body: object) =>
    request(app)
      .post('/api/cash/expenses')
      .set('Authorization', treasurer)
      .send({ category: 'SUPPLIES', label: 'Craies', amount: 100, ...body });
  const journal = async (currencyId = '') =>
    (
      await request(app)
        .get(
          `/api/cash/journal?from=2026-12-01&to=2026-12-31${currencyId && `&currencyId=${currencyId}`}`,
        )
        .set('Authorization', treasurer)
        .expect(200)
    ).body.data;
  const receive = async (amount: string, currencyId: string) => {
    const student = await createStudent(tenant.subSchoolId);
    await db.insert(payments).values({
      studentId: student.id,
      amount,
      currencyId,
      type: 'TUITION',
      status: 'PAID',
      method: 'CASH',
      paymentDate: new Date('2026-12-05T12:00:00Z'),
    });
  };

  beforeEach(async () => {
    tenant = await createTenant();
    const [country] = await db.select().from(countries);
    await db.update(countries).set({ code: 'COD' }).where(eq(countries.id, country!.id));
    [cdf, usd] = await db
      .insert(currencies)
      .values([
        { code: 'CDF', name: 'Franc congolais', symbol: 'FC' },
        { code: 'USD', name: 'Dollar américain', symbol: '$' },
      ])
      .returning();
    treasurer = bearer({
      id: (await createUser('director')).id,
      role: 'director',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
  });

  describe('the expenses', () => {
    it("are in the school's currency unless another is named, and refuse an unknown one", async () => {
      expect((await expense({ expenseDate: '2026-12-02' })).body.data).toMatchObject({
        currencyId: cdf.id,
        currency: 'FC',
      });
      const dollars = await expense({ expenseDate: '2026-12-02', currencyId: usd.id });
      expect(dollars.body.data).toMatchObject({ currencyId: usd.id, currency: '$' });
      expect((await expense({ currencyId: crypto.randomUUID() })).status).toBe(400);
    });

    it('are listed in one currency at a time', async () => {
      await expense({ label: 'En francs', expenseDate: '2026-12-02' });
      await expense({ label: 'En dollars', expenseDate: '2026-12-02', currencyId: usd.id });
      const read = async (query = '') =>
        (
          await request(app)
            .get(`/api/cash/expenses${query}`)
            .set('Authorization', treasurer)
            .expect(200)
        ).body.data as Array<{ label: string }>;

      expect((await read()).map((row) => row.label)).toEqual(['En francs']);
      expect((await read(`?currencyId=${usd.id}`)).map((row) => row.label)).toEqual(['En dollars']);
    });
  });

  it('keeps a journal for each currency, and adds none to another', async () => {
    await receive('100000.00', cdf.id);
    await receive('20.00', usd.id);
    await expense({ amount: 30000, expenseDate: '2026-12-02' });
    await expense({ amount: 5, expenseDate: '2026-12-03', currencyId: usd.id });

    const francs = await journal();
    expect(francs).toMatchObject({ currency: 'FC', currencyId: cdf.id, balance: 70000 });
    expect(francs.receipts.total).toBe(100000);
    expect(francs.expenses.total).toBe(30000);
    expect(francs.currencies.map((c: { code: string }) => c.code)).toEqual(['CDF', 'USD']);

    const dollars = await journal(usd.id);
    expect(dollars).toMatchObject({ currency: '$', currencyId: usd.id, balance: 15 });
    expect(dollars.receipts.total).toBe(20);
    expect(dollars.expenses.total).toBe(5);
  });

  describe('the payroll', () => {
    let workerId: string;

    const generate = () =>
      request(app)
        .post('/api/payroll/generate')
        .set('Authorization', treasurer)
        .send({ month: '2026-12' });
    const month = async (currencyId = '') =>
      (
        await request(app)
          .get(`/api/payroll?month=2026-12${currencyId && `&currencyId=${currencyId}`}`)
          .set('Authorization', treasurer)
          .expect(200)
      ).body.data;

    beforeEach(async () => {
      workerId = (await createWorker(tenant.subSchoolId)).id;
      await db.update(workers).set({ salary: '90000.00' }).where(eq(workers.id, workerId));
    });

    it('opens a month in the school currency, and a line can be paid in another', async () => {
      await generate();
      const opened = await month();
      expect(opened).toMatchObject({ currency: 'FC', currencyId: cdf.id });
      const line = opened.lines[0];
      expect(line).toMatchObject({ currencyId: cdf.id, amount: 90000 });

      const change = (body: object) =>
        request(app).patch(`/api/payroll/${line.id}`).set('Authorization', treasurer).send(body);
      // The salary on file has no currency: it is only kept from the school's own.
      expect(
        (await change({ currencyId: usd.id, baseAmount: 300, saveAsSalary: true })).status,
      ).toBe(400);
      expect((await change({ currencyId: usd.id, baseAmount: 300 })).status).toBe(200);

      // The line is now in the dollars, and the month in francs has nobody.
      expect((await month()).lines).toHaveLength(0);
      const dollars = await month(usd.id);
      expect(dollars.lines).toHaveLength(1);
      expect(dollars.totals).toMatchObject({ net: 300, pending: 300, paid: 0 });
      expect(dollars.currencies.map((c: { code: string }) => c.code)).toEqual(['CDF', 'USD']);
    });

    it('writes the salary among the expenses of the currency it was paid in', async () => {
      await generate();
      const { lines } = await month();
      const id = lines[0].id as string;
      await request(app)
        .patch(`/api/payroll/${id}`)
        .set('Authorization', treasurer)
        .send({ currencyId: usd.id, baseAmount: 300 })
        .expect(200);
      await request(app)
        .post(`/api/payroll/${id}/pay`)
        .set('Authorization', treasurer)
        .send({ paymentDate: '2026-12-28' })
        .expect(200);

      expect((await journal()).expenses.total).toBe(0);
      expect((await journal(usd.id)).expenses.total).toBe(300);

      // The payslip says it in dollars.
      const slip = await new PayslipCollector().collect(
        { payrollId: id },
        { subSchoolId: tenant.subSchoolId },
      );
      expect(slip.school.currency).toBe('$');
      expect(slip.pay.net).toBe(300);
    });
  });
});
