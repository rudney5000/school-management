import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { bulletinSummary } from '@/modules/document-pdf/strategies/bulletin.pdf-strategy';
import { FRENCH_SCALE, DEFAULT_SCALE } from '@/modules/grading/grading';
import { classWithGrades, directorOf } from '../setup/documents';
import { createTenant, type Tenant } from '../setup/factories';

const app = createApp();

describe('older report card PDF and the grading scale', () => {
  let tenant: Tenant;
  let director: string;
  let scope: { subSchoolId: string; classId: string; studentId: string; academicPeriodId: string };

  beforeEach(async () => {
    tenant = await createTenant();
    director = await directorOf(tenant);
    const data = await classWithGrades(tenant);
    scope = {
      subSchoolId: tenant.subSchoolId,
      classId: data.klass.id,
      studentId: data.students[0]!.id,
      academicPeriodId: data.period.id,
    };
  });

  const choose = (settings: object | null) =>
    request(app)
      .put(`/api/grading?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', director)
      .send({ scope: 'sub_school', settings })
      .expect(200);
  const sign = () =>
    request(app)
      .post('/api/document-signatures/bulletin')
      .set('Authorization', director)
      .send(scope)
      .expect(201);
  const isStale = async () =>
    (
      await request(app)
        .get('/api/document-signatures/bulletin/status')
        .query(scope)
        .set('Authorization', director)
        .expect(200)
    ).body.data.isStale as boolean;
  const pdf = () =>
    request(app)
      .get('/api/document-pdf/bulletin/pdf')
      .query({ ...scope, locale: 'fr' })
      .set('Authorization', director);

  // 30/40 (coefficient 4) and 15/20 (coefficient 2).
  it('adds no result for a school that chose no scale', async () => {
    expect(await bulletinSummary(scope)).toBeNull();
  });

  it('prints the result and the mention of the scale of the school', async () => {
    await choose(FRENCH_SCALE);

    expect(await bulletinSummary(scope)).toEqual({ result: '15 / 20', mention: 'Bien' });
  });

  it('prints the points added up when that is how the school counts', async () => {
    await choose(DEFAULT_SCALE);

    expect(await bulletinSummary(scope)).toEqual({
      result: '45 / 60 (75 %)',
      mention: 'Grande distinction',
    });
  });

  it('leaves the signature of a school without a scale valid', async () => {
    await sign();

    expect(await isStale()).toBe(false);
  });

  it('asks for a new signature when the scale changes what is printed', async () => {
    await sign();

    await choose(FRENCH_SCALE);

    expect(await isStale()).toBe(true);
    await pdf().expect(409);

    // Not rendered here: the test runner loads the PDF library twice, so its
    // fonts are not found. The server loads it once.
    await sign();
    expect(await isStale()).toBe(false);
  });

  it('is valid again as signed once the school gives its scale up', async () => {
    await sign();
    await choose(FRENCH_SCALE);

    await choose(null);

    expect(await isStale()).toBe(false);
  });
});
