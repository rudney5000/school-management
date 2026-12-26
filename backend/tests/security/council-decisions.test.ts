import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { councilDecisions, enrollments } from '@/db/schema';
import { configureDocuments } from '@/modules/documents/documents.module';
import { bearer } from '../setup/auth';
import {
  MemoryFiles,
  classWithGrades,
  directorOf,
  issueBody,
  publishedStarter,
} from '../setup/documents';
import {
  createStudent,
  createTenant,
  createEnrollment,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

type Role = 'admin' | 'director' | 'secretary' | 'teacher' | 'parent' | 'student';

async function tokenFor(tenant: Tenant, role: Role) {
  const user = await createUser(role);
  return bearer({ id: user.id, role, schoolId: tenant.schoolId, subSchoolId: tenant.subSchoolId });
}

describe('the decisions of the class council', () => {
  let tenant: Tenant;
  let data: Awaited<ReturnType<typeof classWithGrades>>;
  let admin: string;
  let director: string;
  let first: Awaited<ReturnType<typeof classWithGrades>>['students'][number];
  let second: typeof first;

  const path = (studentId: string, periodId = data.period.id) =>
    `/api/council/periods/${periodId}/students/${studentId}`;
  const decide = (token: string, studentId: string, body: object, periodId?: string) =>
    request(app).put(path(studentId, periodId)).set('Authorization', token).send(body);
  const ofClass = async (token = admin) =>
    (
      await request(app)
        .get(`/api/council/periods/${data.period.id}/classes/${data.klass.id}`)
        .set('Authorization', token)
        .expect(200)
    ).body.data as Array<{
      studentId: string;
      decision: string;
      remark: string | null;
      distinction?: string | null;
      warnings?: number;
      reprimands?: number;
      exclusionDays?: number;
    }>;

  beforeEach(async () => {
    configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
    tenant = await createTenant();
    data = await classWithGrades(tenant);
    first = data.students[0]!;
    second = data.students[1]!;
    admin = await tokenFor(tenant, 'admin');
    director = await directorOf(tenant);
  });
  afterAll(() => configureDocuments({}));

  describe('writing', () => {
    it('records a decision and a remark, and changes them', async () => {
      await decide(admin, first.id, { decision: 'Admise', remark: 'Bon trimestre.' }).expect(200);
      expect(await ofClass()).toEqual([
        expect.objectContaining({
          studentId: first.id,
          decision: 'Admise',
          remark: 'Bon trimestre.',
        }),
      ]);

      await decide(director, first.id, { decision: 'Redouble' }).expect(200);

      expect(await ofClass()).toEqual([
        expect.objectContaining({ studentId: first.id, decision: 'Redouble', remark: null }),
      ]);
      expect(await db.select().from(councilDecisions)).toHaveLength(1);
    });

    it('shows the decision of a student the class graded, who is enrolled elsewhere now', async () => {
      await db
        .update(enrollments)
        .set({ archivedAt: new Date() })
        .where(eq(enrollments.studentId, first.id));
      await decide(admin, first.id, { decision: 'Admise' }).expect(200);

      expect((await ofClass()).map((d) => d.studentId)).toEqual([first.id]);
    });

    it('takes the decision away when both fields are empty, and refuses a remark with no decision', async () => {
      await decide(admin, first.id, { decision: 'Admise' }).expect(200);

      await decide(admin, first.id, { decision: '', remark: 'Seule' }).expect(400);
      await decide(admin, first.id, { decision: '  ', remark: '' }).expect(200);

      expect(await ofClass()).toEqual([]);
    });

    it('records the conduct and the honour of the term, with no decision about the year', async () => {
      await decide(admin, first.id, {
        distinction: 'Tableau d’honneur + Félicitations',
        warnings: 1,
        reprimands: 2,
        exclusionDays: 3,
      }).expect(200);

      expect(await ofClass()).toEqual([
        expect.objectContaining({
          studentId: first.id,
          decision: '',
          distinction: 'Tableau d’honneur + Félicitations',
          warnings: 1,
          reprimands: 2,
          exclusionDays: 3,
        }),
      ]);
      // A remark still needs a decision to go with it.
      await decide(admin, first.id, { remark: 'Seule', warnings: 1 }).expect(400);
      // Counts are whole and bounded.
      await decide(admin, first.id, { warnings: -1 }).expect(400);
      await decide(admin, first.id, { exclusionDays: 400 }).expect(400);
      await decide(admin, first.id, { reprimands: 1.5 }).expect(400);
      // Everything back to nothing takes the record away.
      await decide(admin, first.id, {}).expect(200);
      expect(await ofClass()).toEqual([]);
    });

    it('writes the decision on one line, trimmed, and refuses one that is too long', async () => {
      await decide(admin, first.id, { decision: '  Admise \n avec   distinction ' }).expect(200);

      expect((await ofClass())[0]!.decision).toBe('Admise avec distinction');
      await decide(admin, first.id, { decision: 'x'.repeat(101) }).expect(400);
      await decide(admin, first.id, { decision: 'Admise', remark: 'x'.repeat(501) }).expect(400);
    });

    it('is open to the admin and the director, and to nobody else', async () => {
      for (const role of ['admin', 'director'] as const) {
        await decide(await tokenFor(tenant, role), first.id, { decision: 'Admise' }).expect(200);
      }
      for (const role of ['secretary', 'teacher', 'parent', 'student'] as const) {
        await decide(await tokenFor(tenant, role), first.id, { decision: 'Exclu' }).expect(403);
      }
      expect((await ofClass())[0]!.decision).toBe('Admise');
    });
  });

  describe('for the whole class', () => {
    const fill = (token: string, body: object) =>
      request(app)
        .post(`/api/council/periods/${data.period.id}/classes/${data.klass.id}/fill`)
        .set('Authorization', token)
        .send(body);

    it('gives one decision to those who have none, and leaves the others', async () => {
      await decide(admin, first.id, { decision: 'Redouble' }).expect(200);

      const res = await fill(admin, { decision: 'Admise' }).expect(200);

      expect(res.body.data).toEqual({ filled: 2 });
      const decisions = new Map((await ofClass()).map((d) => [d.studentId, d.decision]));
      expect(decisions.get(first.id)).toBe('Redouble');
      expect(decisions.get(second.id)).toBe('Admise');
      expect(decisions.size).toBe(3);
      expect((await fill(admin, { decision: 'Admise' }).expect(200)).body.data).toEqual({
        filled: 0,
      });
    });

    it('gives the decision to a student who only has conduct recorded, and keeps it', async () => {
      await decide(admin, first.id, { warnings: 2 }).expect(200);

      const res = await fill(admin, { decision: 'Admise' }).expect(200);

      expect(res.body.data).toEqual({ filled: 3 });
      const own = (await ofClass()).find((d) => d.studentId === first.id)!;
      expect(own).toMatchObject({ decision: 'Admise', warnings: 2 });
    });

    it('skips a student who is gone or who left the class, and refuses an empty decision', async () => {
      const left = await createStudent(tenant.subSchoolId);
      const old = await createEnrollment(left.id, data.klass.id);
      await db
        .update(enrollments)
        .set({ archivedAt: new Date() })
        .where(eq(enrollments.id, old.id));

      expect((await fill(admin, { decision: 'Admise' }).expect(200)).body.data.filled).toBe(3);
      await fill(admin, { decision: '   ' }).expect(400);
      await fill(admin, {}).expect(400);
    });

    it('is refused to a teacher and to the secretary', async () => {
      await fill(await tokenFor(tenant, 'teacher'), { decision: 'Admise' }).expect(403);
      await fill(await tokenFor(tenant, 'secretary'), { decision: 'Admise' }).expect(403);
      expect(await db.select().from(councilDecisions)).toEqual([]);
    });
  });

  describe('reading', () => {
    it('is open to the direction and the teachers, and shut to the secretary and the families', async () => {
      await decide(admin, first.id, { decision: 'Admise' }).expect(200);

      for (const role of ['teacher', 'admin', 'director'] as const) {
        expect(await ofClass(await tokenFor(tenant, role))).toHaveLength(1);
      }
      for (const role of ['secretary', 'parent', 'student'] as const) {
        await request(app)
          .get(`/api/council/periods/${data.period.id}/classes/${data.klass.id}`)
          .set('Authorization', await tokenFor(tenant, role))
          .expect(403);
      }
    });
  });

  describe('on the report card', () => {
    const issue = async (student = first) =>
      (
        await request(app)
          .post('/api/documents/issued')
          .set('Authorization', director)
          .send(issueBody(data, student))
          .expect(201)
      ).body.data;

    it('prints the decision and the remark of the council, and nothing when there is none', async () => {
      await publishedStarter(director);
      await decide(admin, first.id, { decision: 'Admise', remark: 'Félicitations.' }).expect(200);

      const withDecision = await issue(first);
      const without = await issue(second);

      expect(withDecision.payload).toMatchObject({
        decision: 'Admise',
        councilRemark: 'Félicitations.',
      });
      expect(without.payload).toMatchObject({ decision: null, councilRemark: null });
    });

    it('prints the conduct of the term, zeros when there is none, and no decision for a conduct-only term', async () => {
      await publishedStarter(director);
      await decide(admin, first.id, {
        distinction: 'Tableau d’honneur',
        warnings: 1,
        exclusionDays: 2,
      }).expect(200);

      const own = await issue(first);
      const other = await issue(second);

      expect(own.payload).toMatchObject({
        decision: null,
        council: { distinction: 'Tableau d’honneur', warnings: 1, reprimands: 0, exclusionDays: 2 },
      });
      expect(other.payload).toMatchObject({
        council: { distinction: null, warnings: 0, reprimands: 0, exclusionDays: 0 },
      });
    });

    it('does not change a report card that was issued: the new decision is for the next one', async () => {
      await publishedStarter(director);
      await decide(admin, first.id, { decision: 'Admise' }).expect(200);
      const issued = await issue(first);

      await decide(admin, first.id, { decision: 'Redouble' }).expect(200);

      const again = await request(app)
        .get(`/api/documents/issued/${issued.id}`)
        .set('Authorization', director)
        .expect(200);
      expect(again.body.data.payload.decision).toBe('Admise');
    });
  });

  describe('between schools', () => {
    it("never reaches another school's periods, classes or students", async () => {
      const foreign = await createTenant();
      const theirs = await classWithGrades(foreign);
      const stranger = theirs.students[0]!;

      await decide(admin, stranger.id, { decision: 'Admise' }).expect(404);
      await decide(admin, first.id, { decision: 'Admise' }, theirs.period.id).expect(404);
      await request(app)
        .get(`/api/council/periods/${data.period.id}/classes/${theirs.klass.id}`)
        .set('Authorization', admin)
        .expect(404);
      await request(app)
        .post(`/api/council/periods/${theirs.period.id}/classes/${data.klass.id}/fill`)
        .set('Authorization', admin)
        .send({ decision: 'Admise' })
        .expect(404);

      expect(await db.select().from(councilDecisions)).toEqual([]);
    });
  });
});
