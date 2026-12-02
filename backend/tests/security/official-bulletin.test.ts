import request from 'supertest';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { academicPeriods } from '@/db/schema';
import { configureDocuments } from '@/modules/documents/documents.module';
import { bearer } from '../setup/auth';
import {
  MemoryFiles,
  classWithGrades,
  closePeriod,
  directorOf,
  issueBody,
  publishedStarter,
} from '../setup/documents';
import {
  createParent,
  createTenant,
  createUser,
  linkParentToStudent,
  type Tenant,
} from '../setup/factories';

const app = createApp();

beforeEach(() => {
  configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
});
afterAll(() => configureDocuments({}));

/** A report card is official only once its period is closed (ADR-010 D5). */
describe('the official bulletin', () => {
  let tenant: Tenant;
  let director: string;
  let data: Awaited<ReturnType<typeof classWithGrades>>;
  let parent: string;

  beforeEach(async () => {
    tenant = await createTenant();
    director = await directorOf(tenant);
    // The period stays open: each test closes it when it needs to.
    data = await classWithGrades(tenant, { closed: false });
    const guardian = await createParent(tenant.subSchoolId);
    await linkParentToStudent(guardian.id, data.students[0]!.id);
    const account = await createUser('parent', { parentId: guardian.id });
    parent = bearer({
      id: account.id,
      role: 'parent',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
  });

  const scope = (n = 0) => ({
    subSchoolId: tenant.subSchoolId,
    classId: data.klass.id,
    academicPeriodId: data.period.id,
    studentId: data.students[n]!.id,
  });
  const sign = (n = 0) =>
    request(app)
      .post('/api/document-signatures/bulletin')
      .set('Authorization', director)
      .send(scope(n));
  const status = async () =>
    (
      await request(app)
        .get('/api/document-signatures/bulletin/status')
        .query(scope())
        .set('Authorization', director)
        .expect(200)
    ).body.data;
  const pdf = (token: string) =>
    request(app)
      .get('/api/document-pdf/bulletin/pdf')
      .query({ ...scope(), locale: 'fr' })
      .set('Authorization', token);
  const reopen = () =>
    db
      .update(academicPeriods)
      .set({ closedAt: null })
      .where(eq(academicPeriods.id, data.period.id));

  describe('signing', () => {
    it('is refused while the period is open', async () => {
      const res = await sign().expect(409);

      expect(res.body.error.code).toBe('PERIOD_OPEN');
      expect(await status()).toEqual({ isSigned: false, awaitingClosure: true });
    });

    it('refuses a whole class one by one, and signs it once the period is closed', async () => {
      const { studentId: _studentId, ...klass } = scope();
      const batch = () =>
        request(app)
          .post('/api/document-signatures/bulletin/batch')
          .set('Authorization', director)
          .send(klass);

      const before = (await batch().expect(201)).body.data;
      expect(before.map((r: { success: boolean }) => r.success)).toEqual([false, false, false]);

      await closePeriod(data.period.id);
      const after = (await batch().expect(201)).body.data;
      expect(after.map((r: { success: boolean }) => r.success)).toEqual([true, true, true]);
    });

    it('stops counting while a period is reopened, and counts again once closed if nothing changed', async () => {
      await closePeriod(data.period.id);
      await sign().expect(201);
      expect(await status()).toMatchObject({
        isSigned: true,
        isStale: false,
        awaitingClosure: false,
      });

      await reopen();
      expect(await status()).toEqual({ isSigned: false, awaitingClosure: true });

      await closePeriod(data.period.id);
      expect(await status()).toMatchObject({ isSigned: true, isStale: false });
    });
  });

  describe('the PDF', () => {
    it('is provisional for the school’s staff while the period is open', async () => {
      const res = await pdf(director).expect(200);

      expect(res.headers['content-disposition']).toContain('bulletin-provisoire.pdf');
      expect(res.body.subarray(0, 4).toString()).toBe('%PDF');
    });

    it('is refused to the family while the period is open', async () => {
      const res = await pdf(parent).expect(409);

      expect(res.body.error.code).toBe('PERIOD_OPEN');
    });

    it('stays provisional after the closing until it is signed, then is the signed one', async () => {
      await closePeriod(data.period.id);

      expect((await pdf(director).expect(422)).body.error.code).toBe('NOT_SIGNED');
      await sign().expect(201);
      const official = await pdf(director).expect(200);
      expect(official.headers['content-disposition']).toContain('bulletin.pdf');
      await pdf(parent).expect(200);
    });

    it('goes back to provisional when the period is reopened, even if signed', async () => {
      await closePeriod(data.period.id);
      await sign().expect(201);
      await reopen();

      const res = await pdf(director).expect(200);
      expect(res.headers['content-disposition']).toContain('bulletin-provisoire.pdf');
      await pdf(parent).expect(409);
    });
  });

  describe('the document of the engine', () => {
    let templateId: string;
    beforeEach(async () => {
      templateId = (await publishedStarter(director)).id;
    });
    const issue = () =>
      request(app)
        .post('/api/documents/issued')
        .set('Authorization', director)
        .send({ ...issueBody(data), templateId });

    it('is not issued while the period is open, then is', async () => {
      const refused = await issue();
      expect(refused.status).toBe(409);
      expect(refused.body.error.code).toBe('PERIOD_OPEN');

      await closePeriod(data.period.id);
      await issue().expect(201);
    });
  });

  describe('what a family may ask for', () => {
    let templateId: string;
    beforeEach(async () => {
      templateId = (await publishedStarter(director)).id;
      await request(app)
        .put(`/api/document-requests/templates/${templateId}?subSchoolId=${tenant.subSchoolId}`)
        .set('Authorization', director)
        .send({ requestable: true })
        .expect(200);
    });
    const options = async () =>
      (
        await request(app)
          .get('/api/document-requests/mine/options')
          .set('Authorization', parent)
          .expect(200)
      ).body.data;
    const ask = () =>
      request(app).post('/api/document-requests/mine').set('Authorization', parent).send({
        studentId: data.students[0]!.id,
        templateId,
        academicPeriodId: data.period.id,
      });

    it('offers only the closed periods, and refuses the others', async () => {
      expect((await options())[0].periods).toEqual([]);
      const refused = await ask();
      expect(refused.status).toBe(409);
      expect(refused.body.error.code).toBe('PERIOD_OPEN');

      await closePeriod(data.period.id);
      expect((await options())[0].periods).toEqual([{ id: data.period.id, name: '1er Trimestre' }]);
      await ask().expect(201);
    });
  });
});
