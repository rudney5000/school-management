import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { issuedDocuments } from '@/db/schema';
import { FRENCH_SCALE } from '@/modules/grading/grading';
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

  describe('the document of the engine', () => {
    let templateId: string;
    beforeEach(async () => {
      templateId = (await publishedStarter(director)).id;
    });
    const issue = (token = director, n = 0) =>
      request(app)
        .post('/api/documents/issued')
        .set('Authorization', token)
        .send({ ...issueBody(data, data.students[n]), templateId });
    const preview = () =>
      request(app)
        .post('/api/documents/preview')
        .set('Authorization', director)
        .send({ ...issueBody(data), subSchoolId: tenant.subSchoolId, templateId })
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => done(null, Buffer.concat(chunks)));
        });

    it('is not issued while the period is open, then is', async () => {
      const refused = await issue();
      expect(refused.status).toBe(409);
      expect(refused.body.error.code).toBe('PERIOD_OPEN');

      await closePeriod(data.period.id);
      await issue().expect(201);
    });

    it('shows the staff where an open period stands, as a draft that is not kept', async () => {
      const res = await preview().expect(200);

      expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      expect(await db.select().from(issuedDocuments)).toHaveLength(0);
    });

    it('lets the secretary issue it once the head has opened the template, and not before', async () => {
      await closePeriod(data.period.id);
      const secretary = await createUser('secretary');
      const token = bearer({
        id: secretary.id,
        role: 'secretary',
        schoolId: tenant.schoolId,
        subSchoolId: tenant.subSchoolId,
      });
      const delegation = (delegable: boolean) =>
        request(app)
          .post(`/api/documents/templates/${templateId}/delegation`)
          .set('Authorization', director)
          .send({ delegable })
          .expect(200);

      await delegation(false);
      const refused = await issue(token);
      expect(refused.status).toBe(403);
      expect(refused.body.error.code).toBe('NOT_DELEGABLE');

      await delegation(true);
      await issue(token).expect(201);
    });

    it('prints the result and the mention of the scale of the school', async () => {
      await closePeriod(data.period.id);
      await request(app)
        .put(`/api/grading?subSchoolId=${tenant.subSchoolId}`)
        .set('Authorization', director)
        .send({ scope: 'sub_school', settings: FRENCH_SCALE })
        .expect(200);

      const issued = await issue().expect(201);

      // 30/40 (coefficient 4) and 15/20 (coefficient 2): 15 out of 20.
      expect(issued.body.data.payload).toMatchObject({ mention: 'Bien' });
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
