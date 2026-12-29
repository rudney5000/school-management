import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { courses, students } from '@/db/schema';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { bearer } from '../setup/auth';
import { configureDocuments } from '@/modules/documents/documents.module';
import {
  retakeTotalOf,
  summaryOf,
  totalOf,
} from '@/modules/documents/collectors/results-summary.collector';
import { resultsSummarySheet } from '@/modules/documents/results-summary-sheet';
import { MemoryFiles, classWithGrades, directorOf } from '../setup/documents';
import {
  createEnrollment,
  createStudent,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

const girl = (average: number | null) => ({ girl: true, average });
const boy = (average: number | null) => ({ girl: false, average });

describe('the counts of a class by band of the average', () => {
  const { row, retake } = summaryOf('3ème/A', [
    boy(18.5),
    girl(17.2),
    girl(13.9),
    boy(10),
    girl(9.85),
    boy(9.5),
    boy(8),
    girl(0.4),
    girl(null),
    boy(null),
  ]);

  it('counts who was enrolled, present and absent, and the girls among them', () => {
    expect(row.enrolled).toEqual({ total: 10, girls: 5 });
    expect(row.present).toEqual({ total: 8, girls: 4 });
    expect(row.absent).toEqual({ total: 2, girls: 1 });
  });

  it('puts the admitted in the band of their whole mark, the top one taking 18 and above', () => {
    expect(row.admitted).toMatchObject({
      b18: 1,
      b17: 1,
      b13: 1,
      b10: 1,
      b16: 0,
      total: 4,
      girls: 2,
    });
    expect(row.admitted.percent).toBe(50);
  });

  it('puts the failed in their band, and counts under 10 only', () => {
    expect(row.failed).toMatchObject({ b9: 2, b8: 1, b0: 1, b5: 0, total: 4, girls: 2 });
    expect(row.failed.percent).toBe(50);
  });

  it('counts who failed by a hair, each column including those above it', () => {
    expect(retake).toMatchObject({
      class: '3ème/A',
      b980: 1,
      b960: 1,
      b940: 2,
      b920: 2,
      b900: 2,
      total: 2,
      girls: 1,
    });
  });

  it('takes a mark of exactly 10 as admitted and one of 9.99 as failed', () => {
    const edge = summaryOf('X', [boy(10), boy(9.99)]);
    expect(edge.row.admitted.total).toBe(1);
    expect(edge.row.failed.b9).toBe(1);
  });

  it('adds the classes up, and gives the percentages of the whole', () => {
    const other = summaryOf('4ème/A', [boy(12), boy(12), girl(5), girl(null)]);
    const total = totalOf([row, other.row]);
    expect(total.enrolled.total).toBe(14);
    expect(total.present.total).toBe(11);
    expect(total.admitted.total).toBe(6);
    expect(total.admitted.percent).toBe(54.55);
    expect(retakeTotalOf([retake, other.retake], 11)).toMatchObject({ class: 'TOTAL', total: 2 });
  });

  it('is zero everywhere for a class where nobody has a mark yet', () => {
    const empty = summaryOf('6ème/A', [boy(null), girl(null)]);
    expect(empty.row.present.total).toBe(0);
    expect(empty.row.admitted.percent).toBe(0);
    expect(empty.row.failed.percent).toBe(0);
  });
});

describe('the results summary of a term, issued', () => {
  let tenant: Tenant;
  let director: string;
  let data: Awaited<ReturnType<typeof classWithGrades>>;

  const post = (path: string, token: string, body: object) =>
    request(app).post(path).set('Authorization', token).send(body);
  const issue = (token: string, extra: object = {}) =>
    post('/api/documents/issued', token, {
      type: 'results_summary',
      subSchoolId: tenant.subSchoolId,
      params: { academicPeriodId: data.period.id, ...extra },
    });
  const as = async (role: 'secretary' | 'admin' | 'treasurer' | 'teacher') =>
    bearer({
      id: (await createUser(role)).id,
      role,
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });

  beforeEach(async () => {
    configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
    tenant = await createTenant();
    director = await directorOf(tenant);
    data = await classWithGrades(tenant);
    const template = await post('/api/documents/templates', director, {
      documentType: 'results_summary',
      name: 'Résultats globaux',
      starter: 'results-summary',
    }).expect(201);
    await post(`/api/documents/templates/${template.body.data.id}/publish`, director, {
      note: 'v1',
    }).expect(201);
  });
  afterAll(() => configureDocuments({}));

  it('reads the averages of the class, and counts the enrolled with no mark as absent', async () => {
    // Marks of the fixture: two students at 15 out of 20, one at 10. A fourth has none.
    const nobody = await createStudent(tenant.subSchoolId);
    await createEnrollment(nobody.id, data.klass.id);

    const res = await issue(director).expect(201);
    const payload = res.body.data.payload;

    expect(payload.period.name).toBe('1er Trimestre');
    expect(payload.rows).toHaveLength(1);
    expect(payload.rows[0]).toMatchObject({
      class: data.klass.name,
      enrolled: { total: 4 },
      present: { total: 3 },
      absent: { total: 1 },
      admitted: { b15: 2, b10: 1, total: 3, percent: 100 },
      failed: { total: 0, percent: 0 },
    });
    expect(payload.totals.enrolled.total).toBe(4);
    expect(payload.scope.classes).toBe(data.klass.name);
    expect(res.body.data.number).toMatch(/-RES-/);
  });

  it('prints the statement as a PDF', async () => {
    const res = await issue(director).expect(201);
    const pdf = await request(app)
      .get(`/api/documents/issued/${res.body.data.id}/pdf`)
      .set('Authorization', director)
      .expect(200)
      .expect('Content-Type', 'application/pdf');
    expect(pdf.body.length).toBeGreaterThan(1000);
  });

  it('counts only the girls or only the boys when asked, and says so in its scope', async () => {
    // The student at 10 out of 20 is a girl: the two others are boys.
    await db
      .update(students)
      .set({ gender: 'female' })
      .where(eq(students.id, data.students[1]!.id));

    const girls = (await issue(director, { sex: 'F' }).expect(201)).body.data.payload;
    expect(girls.scope.sexes).toBe('Féminin');
    expect(girls.rows[0]).toMatchObject({ enrolled: { total: 1, girls: 1 }, admitted: { b10: 1 } });

    const boys = (await issue(director, { sex: 'M' }).expect(201)).body.data.payload;
    expect(boys.scope.sexes).toBe('Masculin');
    expect(boys.rows[0]).toMatchObject({ enrolled: { total: 2, girls: 0 } });

    await issue(director, { sex: 'X' }).expect(400);
  });

  it('judges the students on one subject instead of the term, and says which', async () => {
    const [french] = await db
      .select()
      .from(courses)
      .where(and(eq(courses.subSchoolId, tenant.subSchoolId), eq(courses.code, 'FR')));

    const res = await issue(director, { courseId: french!.id }).expect(201);
    // Out of 20 in French: 15, 10 and 13. The term average of the third would be 14.7.
    expect(res.body.data.payload.scope.subjects).toBe('Français');
    expect(res.body.data.payload.rows[0].admitted).toMatchObject({ b15: 1, b13: 1, b10: 1 });
  });

  it('refuses a subject that is not of the campus', async () => {
    const other = await classWithGrades(await createTenant());
    const [foreign] = await db
      .select()
      .from(courses)
      .where(eq(courses.subSchoolId, other.klass.subSchoolId));
    await issue(director, { courseId: foreign!.id }).expect(404);
    await issue(director, { courseId: 'not-an-id' }).expect(400);
  });

  it('is also a spreadsheet: the same figures, in columns Excel opens as they are', async () => {
    const res = await issue(director).expect(201);
    const sheet = await request(app)
      .get(`/api/documents/issued/${res.body.data.id}/csv`)
      .set('Authorization', director)
      .expect(200)
      .expect('Content-Type', /text\/csv/);
    const lines = sheet.text
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    const header = lines.find((l) => l.startsWith('Classe;Inscrits'))!;
    const own = lines.find((l) => l.startsWith(`${data.klass.name};`))!;
    const cells = own.split(';');

    expect(sheet.text.startsWith('\uFEFF')).toBe(true);
    expect(cells).toHaveLength(header.split(';').length);
    // Enrolled, then the girls among them; the percentage has a decimal comma if it has decimals.
    expect(cells[1]).toBe(String(res.body.data.payload.rows[0].enrolled.total));
    expect(lines.at(-1)!.startsWith('TOTAL;')).toBe(true);
    expect(lines.some((l) => l.startsWith('Classe;dès 9,80'))).toBe(true);
  });

  it('keeps the spreadsheet to what the direction reads, and to its own campus', async () => {
    const issued = (await issue(director).expect(201)).body.data;
    for (const role of ['secretary', 'treasurer'] as const) {
      await request(app)
        .get(`/api/documents/issued/${issued.id}/csv`)
        .set('Authorization', await as(role))
        .expect(404);
    }
    const other = await createTenant();
    await request(app)
      .get(`/api/documents/issued/${issued.id}/csv`)
      .set('Authorization', await directorOf(other))
      .expect(404);
  });

  it('is refused for a class that is not of the campus', async () => {
    const stranger = await classWithGrades(await createTenant());
    await issue(director, { classIds: [stranger.klass.id] }).expect(404);
  });

  it('waits for the period to be closed, since what is issued is official', async () => {
    const open = await classWithGrades(tenant, { closed: false });
    const res = await post('/api/documents/issued', director, {
      type: 'results_summary',
      subSchoolId: tenant.subSchoolId,
      params: { academicPeriodId: open.period.id },
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    // A preview is only a look at where the grades stand.
    await post('/api/documents/preview', director, {
      type: 'results_summary',
      subSchoolId: tenant.subSchoolId,
      params: { academicPeriodId: open.period.id },
    }).expect(200);
  });

  it('is the direction’s: the secretary and the treasurer neither issue nor read it', async () => {
    const issued = (await issue(director).expect(201)).body.data;
    for (const role of ['secretary', 'treasurer', 'teacher'] as const) {
      const token = await as(role);
      expect((await issue(token)).status, role).toBe(403);
      if (role === 'teacher') continue;
      await request(app)
        .get(`/api/documents/issued/${issued.id}`)
        .set('Authorization', token)
        .expect(404);
      const list = await request(app).get('/api/documents/issued').set('Authorization', token);
      expect((list.body.data ?? []).map((d: { id: string }) => d.id)).not.toContain(issued.id);
    }
    // The admin, who runs the school with the director, does read it.
    await request(app)
      .get(`/api/documents/issued/${issued.id}`)
      .set('Authorization', await as('admin'))
      .expect(200);
  });
});

describe('the spreadsheet of a results summary', () => {
  it('quotes a name with a semicolon and keeps a formula from running', () => {
    const { row, retake } = summaryOf('3ème; "A"', [{ girl: true, average: 12 }]);
    const evil = summaryOf('=1+1', [{ girl: false, average: 8 }]);
    const payload = {
      school: { name: 'École', code: 'E', city: 'K', headName: null },
      period: { name: 'T1', schoolYear: '2025-2026' },
      scope: { classes: '', sexes: '', subjects: '' },
      rows: [row, evil.row],
      totals: totalOf([row, evil.row]),
      retake: {
        rows: [retake, evil.retake],
        totals: retakeTotalOf([retake, evil.retake], 2),
      },
    } as unknown as Parameters<typeof resultsSummarySheet>[0];
    const sheet = resultsSummarySheet(payload);

    expect(sheet).toContain('"3ème; ""A""";');
    expect(sheet).toContain("\r\n'=1+1;");
    // 50 % of those present are admitted.
    expect(sheet).toContain(';50;');
  });
});
