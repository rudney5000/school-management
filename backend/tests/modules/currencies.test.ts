import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { bearer } from '../setup/auth';
import { createClass, createTenant, createUser, type Tenant } from '../setup/factories';

const app = createApp();

/** The catalogue of currencies: the platform keeps it, a school picks from it. */
describe('currencies', () => {
  let tenant: Tenant;
  let platform: string;
  let director: string;

  const create = (body: object, token = platform) =>
    request(app).post('/api/currencies').set('Authorization', token).send(body);
  const list = (token: string, query = '') =>
    request(app).get(`/api/currencies${query}`).set('Authorization', token);
  const dataOf = (res: { body: { data?: unknown } }) => res.body.data as Record<string, unknown>[];
  const one = (res: { body: { data?: unknown } }) => res.body.data as Record<string, unknown>;

  beforeEach(async () => {
    tenant = await createTenant();
    platform = bearer({
      id: (await createUser('super_admin')).id,
      role: 'super_admin',
      schoolId: '',
    });
    director = bearer({
      id: (await createUser('director')).id,
      role: 'director',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
  });

  it('is added by the platform, with its code in capitals', async () => {
    const res = await create({ code: 'cdf', name: 'Franc congolais', symbol: 'FC' });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ code: 'CDF', symbol: 'FC', isActive: true });
  });

  it('refuses a code that is not three letters', async () => {
    for (const code of ['CD', 'CDFS', 'C1F', '']) {
      expect((await create({ code, name: 'X', symbol: 'X' })).status).toBe(400);
    }
  });

  it('refuses a second currency with the same code', async () => {
    await create({ code: 'USD', name: 'Dollar américain', symbol: '$' });
    const again = await create({ code: 'usd', name: 'Autre', symbol: '$' });

    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('CURRENCY_CODE_TAKEN');
  });

  it('is changed in its name, its symbol and whether it is offered, never in its code', async () => {
    const created = one(await create({ code: 'XAF', name: 'Franc CFA', symbol: 'F' }));
    const id = created['id'] as string;
    const patch = (body: object) =>
      request(app).patch(`/api/currencies/${id}`).set('Authorization', platform).send(body);

    const changed = await patch({ name: 'Franc CFA (CEMAC)', symbol: 'FCFA', isActive: false });
    expect(changed.status).toBe(200);
    expect(changed.body.data).toMatchObject({
      code: 'XAF',
      name: 'Franc CFA (CEMAC)',
      symbol: 'FCFA',
      isActive: false,
    });
    expect((await patch({ code: 'XOF' })).status).toBe(400);
  });

  it('shows a school only the currencies that are offered, and the platform all of them', async () => {
    await create({ code: 'CDF', name: 'Franc congolais', symbol: 'FC' });
    const off = one(await create({ code: 'GNF', name: 'Franc guinéen', symbol: 'FG' }));
    await request(app)
      .patch(`/api/currencies/${off['id']}`)
      .set('Authorization', platform)
      .send({ isActive: false });

    expect(dataOf(await list(director)).map((row) => row['code'])).toEqual(['CDF']);
    // A school cannot ask for the ones turned off.
    expect(dataOf(await list(director, '?all=true')).map((row) => row['code'])).toEqual(['CDF']);
    expect(dataOf(await list(platform)).map((row) => row['code'])).toEqual(['CDF']);
    expect(dataOf(await list(platform, '?all=true')).map((row) => row['code'])).toEqual([
      'CDF',
      'GNF',
    ]);
  });

  it('is removed by the platform, and not found afterwards', async () => {
    const id = one(await create({ code: 'EUR', name: 'Euro', symbol: '€' }))['id'] as string;
    const remove = () =>
      request(app).delete(`/api/currencies/${id}`).set('Authorization', platform);

    expect((await remove()).status).toBe(204);
    expect((await remove()).status).toBe(404);
  });

  it('is not the business of a school: only the platform adds, changes or removes one', async () => {
    const id = one(await create({ code: 'CDF', name: 'Franc congolais', symbol: 'FC' }))[
      'id'
    ] as string;

    expect((await create({ code: 'USD', name: 'Dollar', symbol: '$' }, director)).status).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/currencies/${id}`)
          .set('Authorization', director)
          .send({ name: 'Autre' })
      ).status,
    ).toBe(403);
    expect(
      (await request(app).delete(`/api/currencies/${id}`).set('Authorization', director)).status,
    ).toBe(403);
  });

  it('is read by someone signed in only', async () => {
    expect((await request(app).get('/api/currencies')).status).toBe(401);
  });

  describe('the currency of a country', () => {
    const countryOf = async () =>
      (
        (await request(app).get('/api/currencies/countries').set('Authorization', platform)).body
          .data as { id: string; currencyId: string | null }[]
      )[0]!;
    const give = (countryId: string, currencyId: string | null, token = platform) =>
      request(app)
        .put(`/api/currencies/countries/${countryId}`)
        .set('Authorization', token)
        .send({ currencyId });

    it('is given by the platform, and a school then bills in it by default', async () => {
      const usd = one(await create({ code: 'USD', name: 'Dollar américain', symbol: '$' }));
      const country = await countryOf();
      expect(country.currencyId).toBeNull();

      expect((await give(country.id, usd['id'] as string)).status).toBe(200);
      expect((await countryOf()).currencyId).toBe(usd['id']);

      const klass = await createClass(tenant.subSchoolId);
      const fee = await request(app)
        .post(`/api/fees/classes/${klass.id}/items`)
        .set('Authorization', director)
        .send({ label: 'Scolarité', amount: 10, frequency: 'YEARLY' });
      expect(fee.body.data).toMatchObject({ currencyId: usd['id'], currency: '$' });

      expect((await give(country.id, null)).status).toBe(200);
      expect((await countryOf()).currencyId).toBeNull();
    });

    it('refuses an unknown or switched-off currency, and anyone but the platform', async () => {
      const off = one(await create({ code: 'GNF', name: 'Franc guinéen', symbol: 'FG' }));
      await request(app)
        .patch(`/api/currencies/${off['id']}`)
        .set('Authorization', platform)
        .send({ isActive: false });
      const country = await countryOf();

      expect((await give(country.id, crypto.randomUUID())).status).toBe(404);
      expect((await give(country.id, off['id'] as string)).status).toBe(400);
      expect((await give(country.id, null, director)).status).toBe(403);
      expect(
        (await request(app).get('/api/currencies/countries').set('Authorization', director)).status,
      ).toBe(403);
    });

    it('keeps a currency that a country uses from being removed', async () => {
      const eur = one(await create({ code: 'EUR', name: 'Euro', symbol: '€' }));
      await give((await countryOf()).id, eur['id'] as string);

      const res = await request(app)
        .delete(`/api/currencies/${eur['id']}`)
        .set('Authorization', platform);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CURRENCY_IN_USE');
    });
  });
});
