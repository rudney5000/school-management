import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { countries, currencies, payments } from '@/db/schema';
import { bearer } from '../setup/auth';
import { xlsxContent } from '../setup/xlsx';
import {
  createClass,
  createEnrollment,
  createStudent,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

/** A school of the DRC bills in CDF, and may bill a line in USD: the two are never added up. */
describe('fees in several currencies', () => {
  let tenant: Tenant;
  let cdf: { id: string };
  let usd: { id: string };
  let klass: { id: string };
  let student: { id: string };
  let director: string;

  const as = async (role: 'director' | 'secretary') =>
    bearer({
      id: (await createUser(role)).id,
      role,
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
  const addFee = (body: object) =>
    request(app)
      .post(`/api/fees/classes/${klass.id}/items`)
      .set('Authorization', director)
      .send({ frequency: 'YEARLY', ...body });
  const get = async (path: string) =>
    (await request(app).get(path).set('Authorization', director).expect(200)).body.data;
  const account = (currency = '') =>
    get(`/api/fees/students/${student.id}${currency && `?currencyId=${currency}`}`);
  const collect = (body: object) =>
    request(app)
      .post(`/api/fees/students/${student.id}/payments`)
      .set('Authorization', director)
      .send({ months: ['YEAR'], ...body });

  beforeEach(async () => {
    tenant = await createTenant();
    [cdf, usd] = await db
      .insert(currencies)
      .values([
        { code: 'CDF', name: 'Franc congolais', symbol: 'FC' },
        { code: 'USD', name: 'Dollar américain', symbol: '$' },
      ])
      .returning();
    // The platform has given the country its currency.
    await db.update(countries).set({ currencyId: cdf.id });
    director = await as('director');
    klass = await createClass(tenant.subSchoolId);
    student = await createStudent(tenant.subSchoolId);
    await createEnrollment(student.id, klass.id);
  });

  it("bills a line in the school's currency unless another is named, and says which", async () => {
    const own = await addFee({ label: 'Scolarité', amount: 100000 });
    expect(own.status).toBe(201);
    expect(own.body.data).toMatchObject({ currencyId: cdf.id, currency: 'FC' });

    const other = await addFee({ label: 'Inscription', amount: 20, currencyId: usd.id });
    expect(other.body.data).toMatchObject({ currencyId: usd.id, currency: '$' });
  });

  it('refuses a currency that is unknown or turned off, and one that changes later', async () => {
    expect((await addFee({ label: 'X', amount: 1, currencyId: crypto.randomUUID() })).status).toBe(
      400,
    );
    await db.update(currencies).set({ isActive: false }).where(eq(currencies.id, usd.id));
    expect((await addFee({ label: 'X', amount: 1, currencyId: usd.id })).status).toBe(400);

    const line = (await addFee({ label: 'Scolarité', amount: 100 })).body.data;
    const change = (body: object) =>
      request(app)
        .patch(`/api/fees/items/${line.id}?subSchoolId=${tenant.subSchoolId}`)
        .set('Authorization', director)
        .send(body);
    expect((await change({ currencyId: usd.id })).status).toBe(409);
    expect((await change({ currencyId: cdf.id, amount: 120 })).status).toBe(200);
  });

  it('reads a class in one currency at a time', async () => {
    await addFee({ label: 'Scolarité', amount: 100000 });
    await addFee({ label: 'Inscription', amount: 20, currencyId: usd.id });

    const inCdf = await get(`/api/fees/classes/${klass.id}`);
    expect(inCdf).toMatchObject({ currency: 'FC', currencyId: cdf.id });
    expect(inCdf.currencies.map((c: { code: string }) => c.code)).toEqual(['CDF', 'USD']);
    expect(inCdf.totals).toMatchObject({ due: 100000, paid: 0, balance: 100000 });
    expect(inCdf.items.map((item: { currency: string }) => item.currency).sort()).toEqual([
      '$',
      'FC',
    ]);

    const inUsd = await get(`/api/fees/classes/${klass.id}?currencyId=${usd.id}`);
    expect(inUsd).toMatchObject({ currency: '$', currencyId: usd.id });
    expect(inUsd.totals).toMatchObject({ due: 20, paid: 0, balance: 20 });
  });

  it('takes a payment in the currency of what it pays, and keeps the accounts apart', async () => {
    await addFee({ label: 'Scolarité', amount: 100000 });
    await addFee({ label: 'Inscription', amount: 20, currencyId: usd.id });

    const paid = await collect({ amount: 20, currencyId: usd.id });
    expect(paid.status).toBe(201);
    expect(paid.body.data).toMatchObject({ currency: '$', currencyId: usd.id, balance: 0 });

    const dollars = await account(usd.id);
    expect(dollars).toMatchObject({ currency: '$', due: 20, paid: 20, balance: 0, status: 'paid' });
    expect(dollars.receipts).toHaveLength(1);

    const francs = await account(cdf.id);
    expect(francs).toMatchObject({ currency: 'FC', due: 100000, paid: 0, balance: 100000 });
    expect(francs.receipts).toHaveLength(0);
    expect(francs.currencies.map((c: { code: string }) => c.code)).toEqual(['CDF', 'USD']);
  });

  it("takes a payment in the school's currency when none is named", async () => {
    await addFee({ label: 'Scolarité', amount: 100000 });
    await addFee({ label: 'Inscription', amount: 20, currencyId: usd.id });

    const paid = await collect({ amount: 40000 });
    expect(paid.body.data).toMatchObject({ currencyId: cdf.id, balance: 60000 });

    const [row] = await db.select().from(payments);
    expect(row!.currencyId).toBe(cdf.id);
  });

  it('keeps a campus without a known currency as it was', async () => {
    // A country the platform has not given a currency: its school has none of the catalogue.
    await db.update(countries).set({ currencyId: null });
    const line = await addFee({ label: 'Scolarité', amount: 5000 });
    expect(line.body.data.currencyId).toBeNull();

    await collect({ amount: 5000 });
    expect(await account()).toMatchObject({ currencyId: null, due: 5000, paid: 5000 });
  });

  it('counts the cash journal and the statistics in the own currency only', async () => {
    await addFee({ label: 'Scolarité', amount: 100000 });
    await addFee({ label: 'Inscription', amount: 20, currencyId: usd.id });
    await collect({ amount: 100000, currencyId: cdf.id });
    await collect({ amount: 20, currencyId: usd.id });

    const treasurer = await as('secretary');
    const today = new Date().toISOString().slice(0, 10);
    const journal = await request(app)
      .get(`/api/cash/journal?from=${today}&to=${today}`)
      .set('Authorization', treasurer)
      .expect(200);
    expect(journal.body.data.receipts.total).toBe(100000);

    const fees = await get('/api/statistics/fees');
    expect(fees.totals).toMatchObject({ due: 100000, received: 100000 });
  });

  it('reads the collection of the fees for each currency, and the group with them', async () => {
    await addFee({ label: 'Scolarité', amount: 100000 });
    await addFee({ label: 'Inscription', amount: 20, currencyId: usd.id });
    await collect({ amount: 20, currencyId: usd.id });
    await collect({ amount: 40000, currencyId: cdf.id });

    const francs = await get('/api/statistics/fees');
    expect(francs).toMatchObject({ currency: 'FC', currencyId: cdf.id });
    expect(francs.currencies.map((c: { code: string }) => c.code)).toEqual(['CDF', 'USD']);
    expect(francs.totals).toMatchObject({ due: 100000, received: 40000 });

    const dollars = await get(`/api/statistics/fees?currencyId=${usd.id}`);
    expect(dollars).toMatchObject({ currency: '$', currencyId: usd.id });
    expect(dollars.totals).toMatchObject({ due: 20, received: 20, balance: 0 });

    const admin = bearer({
      id: (await createUser('admin')).id,
      role: 'admin',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    const overview = (
      await request(app).get('/api/group/overview').set('Authorization', admin).expect(200)
    ).body.data;
    const mine = overview.campuses[0];
    expect(mine.fees).toMatchObject({ currency: 'FC', due: 100000, received: 40000 });
    expect(mine.otherFees).toEqual([
      expect.objectContaining({ currency: '$', due: 20, received: 20 }),
    ]);
    expect(overview.totals.fees.map((line: { currency: string }) => line.currency).sort()).toEqual([
      '$',
      'FC',
    ]);

    // The spreadsheet keeps a row for each currency of the campus, and a total for each.
    const sheet = await request(app)
      .get('/api/group/overview/export')
      .set('Authorization', admin)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const { texts, numbers } = xlsxContent(sheet.body as Buffer);
    expect(texts).toEqual(expect.arrayContaining(['FC', '$']));
    expect(numbers).toEqual(expect.arrayContaining([100000, 40000, 20]));
  });
});
