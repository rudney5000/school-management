import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { academicPeriods, certificates, grades } from '@/db/schema';
import { classWithGrades, closePeriod, directorOf } from '../setup/documents';
import { createEnrollment, createTenant, createUser, type Tenant } from '../setup/factories';

const app = createApp();

describe('signing documents', () => {
  let tenant: Tenant;
  let director: string;
  let data: Awaited<ReturnType<typeof classWithGrades>>;

  beforeEach(async () => {
    tenant = await createTenant();
    director = await directorOf(tenant);
    data = await classWithGrades(tenant);
  });

  const bulletin = (n: number, academicPeriodId = data.period.id) => ({
    subSchoolId: tenant.subSchoolId,
    classId: data.klass.id,
    academicPeriodId,
    studentId: data.students[n]!.id,
  });
  const post = (path: string, body: object, token = director) =>
    request(app).post(`/api/document-signatures/${path}`).set('Authorization', token).send(body);
  const status = async (scope: object) =>
    (
      await request(app)
        .get('/api/document-signatures/bulletin/status')
        .query(scope)
        .set('Authorization', director)
        .expect(200)
    ).body.data;
  const valid = async (scope: object) => {
    const { isSigned, isStale } = await status(scope);
    return isSigned && !isStale;
  };

  describe('report cards', () => {
    it('keeps the signature of each student of a class', async () => {
      await post('bulletin', bulletin(0)).expect(201);
      expect(await status(bulletin(1))).toEqual({ isSigned: false, awaitingClosure: false });

      await post('bulletin', bulletin(1)).expect(201);

      expect(await valid(bulletin(0))).toBe(true);
      expect(await valid(bulletin(1))).toBe(true);
      expect((await status(bulletin(1))).signature.studentId).toBe(data.students[1]!.id);
    });

    it('signs a whole class, every bulletin staying valid', async () => {
      const { studentId: _studentId, ...klass } = bulletin(0);
      const res = await post('bulletin/batch', klass).expect(201);

      expect(res.body.data.map((r: { success: boolean }) => r.success)).toEqual([true, true, true]);
      for (const n of [0, 1, 2]) expect(await valid(bulletin(n)), `student ${n}`).toBe(true);
    });

    it('keeps one signature per period', async () => {
      const [second] = await db
        .insert(academicPeriods)
        .values({
          subSchoolId: tenant.subSchoolId,
          name: '2e Trimestre',
          type: 'trimester',
          startDate: new Date('2026-01-05'),
          endDate: new Date('2026-03-27'),
        })
        .returning();
      const first = await db.select().from(grades);
      await db
        .insert(grades)
        .values(
          first
            .filter((g) => g.studentId === data.students[0]!.id)
            .map(({ id: _id, ...g }) => ({ ...g, academicPeriodId: second!.id })),
        );
      await closePeriod(second!.id);

      await post('bulletin', bulletin(0)).expect(201);
      await post('bulletin', bulletin(0, second!.id)).expect(201);

      expect(await valid(bulletin(0))).toBe(true);
      expect(await valid(bulletin(0, second!.id))).toBe(true);
    });

    it('replaces the signature of the same bulletin when signed again', async () => {
      const before = (await post('bulletin', bulletin(0)).expect(201)).body.data.id;

      const after = (await post('bulletin', bulletin(0)).expect(201)).body.data.id;

      expect(after).not.toBe(before);
      expect((await status(bulletin(0))).signature.id).toBe(after);
    });
  });

  describe('another school', () => {
    let theirs: Awaited<ReturnType<typeof classWithGrades>>;

    beforeEach(async () => {
      theirs = await classWithGrades(await createTenant());
    });

    it('cannot have its bulletins signed under our school', async () => {
      const foreign = {
        subSchoolId: tenant.subSchoolId,
        classId: theirs.klass.id,
        academicPeriodId: theirs.period.id,
      };

      await post('bulletin', { ...foreign, studentId: theirs.students[0]!.id }).expect(403);
      await post('bulletin/batch', foreign).expect(403);
    });

    it('cannot have its certificates or enrollments signed under our school', async () => {
      const student = theirs.students[0]!;
      const issuer = await createUser('director');
      const [certificate] = await db
        .insert(certificates)
        .values({
          studentId: student.id,
          subSchoolId: student.subSchoolId,
          type: 'enrollment',
          content: 'Fréquente leur école.',
          issuedBy: issuer.id,
        })
        .returning();
      const enrollment = await createEnrollment(
        student.id,
        (await classWithGrades(tenant)).klass.id,
      );
      const scope = { subSchoolId: tenant.subSchoolId, studentId: student.id };

      await post('certificate', { ...scope, certificateId: certificate!.id }).expect(403);
      await post('enrollment', { ...scope, enrollmentId: enrollment!.id }).expect(403);
    });
  });
});
