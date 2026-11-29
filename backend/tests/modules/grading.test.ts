import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { academicPeriods } from '@/db/schema';
import { configureDocuments } from '@/modules/documents/documents.module';
import { DEFAULT_SCALE, FRENCH_SCALE, mentionOf, percentOf } from '@/modules/grading/grading';
import { bearer } from '../setup/auth';
import { MemoryFiles, classWithGrades, issueBody, publishedStarter } from '../setup/documents';
import {
  createSubSchool,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const app = createApp();

beforeEach(() => {
  configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
});
afterAll(() => configureDocuments({}));

describe('grading rules', () => {
  const lines = [
    { score: 8, max: 20, coefficient: 5 },
    { score: 18, max: 20, coefficient: 1 },
  ];

  it('adds the points up when coefficients do not weigh', () => {
    expect(percentOf(lines, false)).toBe(65);
  });

  it('weighs each course by its coefficient otherwise', () => {
    // (8×5 + 18×1) / 6 = 9.67 out of 20
    expect(percentOf(lines, true)).toBeCloseTo(48.333, 2);
  });

  it.each([
    [DEFAULT_SCALE, 70, 'Grande distinction'],
    [DEFAULT_SCALE, 49.9, null],
    [FRENCH_SCALE, 50, 'Passable'],
    [FRENCH_SCALE, 70, 'Bien'],
    [FRENCH_SCALE, 80, 'Très bien'],
    [FRENCH_SCALE, 49.9, null],
  ])('reads the mention from the scale of the school', (scale, percent, mention) => {
    expect(mentionOf(percent, scale)).toBe(mention);
  });
});

describe('grading settings', () => {
  let tenant: Tenant;
  let otherSubSchool: string;
  let director: string;
  let superAdmin: string;

  async function staff(role: 'director' | 'secretary' | 'teacher', subSchoolId: string) {
    const worker = await createWorker(subSchoolId);
    const user = await createUser(role, { workerId: worker.id });
    return {
      name: `${worker.firstName} ${worker.lastName}`,
      token: bearer({ id: user.id, role, schoolId: tenant.schoolId, subSchoolId }),
    };
  }

  beforeEach(async () => {
    tenant = await createTenant();
    otherSubSchool = await createSubSchool(tenant.schoolId);
    director = (await staff('director', tenant.subSchoolId)).token;
    const admin = await createUser('super_admin');
    superAdmin = bearer({ id: admin.id, role: 'super_admin', schoolId: '' });
  });

  const read = (token: string, subSchoolId = tenant.subSchoolId) =>
    request(app).get(`/api/grading?subSchoolId=${subSchoolId}`).set('Authorization', token);
  const save = (token: string, body: object, subSchoolId = tenant.subSchoolId) =>
    request(app)
      .put(`/api/grading?subSchoolId=${subSchoolId}`)
      .set('Authorization', token)
      .send(body);

  it('keeps the current scale for a school that set nothing', async () => {
    const res = await read(director).expect(200);

    expect(res.body.data).toMatchObject({
      source: 'default',
      effective: DEFAULT_SCALE,
      canEdit: { subSchool: true, group: false },
    });
  });

  it('lets the director set the scale of their school only', async () => {
    await save(director, { scope: 'sub_school', settings: FRENCH_SCALE }).expect(200);

    expect((await read(director)).body.data).toMatchObject({
      source: 'sub_school',
      effective: FRENCH_SCALE,
    });
    expect((await read(superAdmin, otherSubSchool)).body.data.source).toBe('default');

    await save(director, { scope: 'sub_school', settings: FRENCH_SCALE }, otherSubSchool).expect(
      403,
    );
    await save(director, { scope: 'group', settings: FRENCH_SCALE }).expect(403);
  });

  it('applies the group scale to the schools that have none of their own', async () => {
    await save(superAdmin, { scope: 'group', settings: FRENCH_SCALE }).expect(200);
    const own = { ...DEFAULT_SCALE, passPercent: 40 };
    await save(director, { scope: 'sub_school', settings: own }).expect(200);

    expect((await read(superAdmin, otherSubSchool)).body.data.source).toBe('group');
    expect((await read(director)).body.data.effective).toEqual(own);

    // Giving up its own scale brings the school back to the group's.
    await save(director, { scope: 'sub_school', settings: null }).expect(200);
    expect((await read(director)).body.data).toMatchObject({
      source: 'group',
      effective: FRENCH_SCALE,
    });
  });

  it('keeps who changed the scale', async () => {
    const author = await staff('director', tenant.subSchoolId);
    await save(author.token, { scope: 'sub_school', settings: FRENCH_SCALE }).expect(200);

    const [last] = (await read(author.token)).body.data.history;

    expect(last).toMatchObject({ scope: 'sub_school', by: author.name, reset: false });
  });

  it('lets the staff read it, nobody else change it', async () => {
    for (const role of ['secretary', 'teacher'] as const) {
      const { token } = await staff(role, tenant.subSchoolId);
      expect((await read(token).expect(200)).body.data.canEdit.subSchool).toBe(false);
      await save(token, { scope: 'sub_school', settings: FRENCH_SCALE }).expect(403);
    }
    const student = await createUser('student');
    await read(bearer({ id: student.id, role: 'student', ...tenant })).expect(403);
  });

  it('refuses another school', async () => {
    const elsewhere = await createTenant();

    await read(director, elsewhere.subSchoolId).expect(403);
  });

  it('gives the families the scale their results follow, and nothing else', async () => {
    await save(director, { scope: 'sub_school', settings: FRENCH_SCALE }).expect(200);
    const scale = (token: string, subSchoolId = tenant.subSchoolId) =>
      request(app).get(`/api/grading/scale?subSchoolId=${subSchoolId}`).set('Authorization', token);

    for (const role of ['student', 'parent'] as const) {
      const user = await createUser(role);
      const token = bearer({ id: user.id, role, ...tenant });

      expect((await scale(token).expect(200)).body.data).toEqual(FRENCH_SCALE);
      await scale(token, (await createTenant()).subSchoolId).expect(403);
    }
  });

  it.each([
    ['two mentions at one threshold', [...DEFAULT_SCALE.mentions, { from: 90, label: 'Autre' }]],
    ['a mention under the pass mark', [{ from: 40, label: 'Passable' }]],
  ])('refuses %s', async (_case, mentions) => {
    await save(director, {
      scope: 'sub_school',
      settings: { ...DEFAULT_SCALE, mentions },
    }).expect(400);
  });

  it('is applied to the report card and to the prefill', async () => {
    await save(director, { scope: 'sub_school', settings: FRENCH_SCALE }).expect(200);
    await publishedStarter(director);
    const data = await classWithGrades(tenant);

    const issued = await request(app)
      .post('/api/documents/issued')
      .set('Authorization', director)
      .send(issueBody(data))
      .expect(201);

    // 30/40 and 15/20: 15 out of 20.
    expect(issued.body.data.payload).toMatchObject({
      totals: { obtained: 15, max: 20, percent: 75 },
      mention: 'Bien',
    });

    await db
      .update(academicPeriods)
      .set({ startDate: new Date(), endDate: new Date() })
      .where(eq(academicPeriods.id, data.period.id));
    const prefill = await request(app)
      .get(`/api/documents/prefill/${data.students[0]!.id}?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', director)
      .expect(200);
    expect(prefill.body.data.fields).toMatchObject({ percentage: '75', mention: 'Bien' });
  });
});
