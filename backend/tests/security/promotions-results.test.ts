import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { academicPeriods, councilDecisions, enrollments, grades } from '@/db/schema';
import { classWithGrades, directorOf } from '../setup/documents';
import { createEnrollment, createStudent, createTenant, type Tenant } from '../setup/factories';

const app = createApp();

describe('year-end promotion: what the year gave each student', () => {
  let tenant: Tenant;
  let director: string;
  let data: Awaited<ReturnType<typeof classWithGrades>>;

  const roster = () =>
    request(app)
      .get(`/api/promotions?classId=${data.klass.id}&year=2025-2026`)
      .set('Authorization', director);

  beforeEach(async () => {
    tenant = await createTenant();
    director = await directorOf(tenant);
    // The period of this class is in 2025-2026 and its three students are graded 75, 50 and 75.
    data = await classWithGrades(tenant);
    await db
      .update(enrollments)
      .set({ schoolYear: '2025-2026' })
      .where(eq(enrollments.classId, data.klass.id));
  });

  it('gives the percentage of the year, and the pass mark of the school', async () => {
    const { body } = await roster().expect(200);

    const byId = new Map(
      body.data.students.map((s: { studentId: string; yearPercent: number | null }) => [
        s.studentId,
        s.yearPercent,
      ]),
    );
    expect(byId.get(data.students[0]!.id)).toBe(75);
    expect(byId.get(data.students[1]!.id)).toBe(50);
    expect(body.data.scale).toEqual({ display: 'percent', passPercent: 50 });
  });

  it('gives nothing for a student whose year is not fully graded', async () => {
    const ungraded = await createStudent(tenant.subSchoolId);
    await createEnrollment(ungraded.id, data.klass.id);
    await db
      .update(enrollments)
      .set({ schoolYear: '2025-2026' })
      .where(eq(enrollments.studentId, ungraded.id));

    const { body } = await roster().expect(200);

    const row = body.data.students.find((s: { studentId: string }) => s.studentId === ungraded.id);
    expect(row.yearPercent).toBeNull();
  });

  it('keeps a missing grade of one student from touching the others', async () => {
    // A closed period refuses corrections: open it again, as the test needs a gap in it.
    await db
      .update(academicPeriods)
      .set({ closedAt: null })
      .where(eq(academicPeriods.id, data.period.id));
    const [partial] = await db
      .select({ id: grades.id })
      .from(grades)
      .where(eq(grades.studentId, data.students[1]!.id))
      .limit(1);
    await db.update(grades).set({ score: null }).where(eq(grades.id, partial!.id));

    const { body } = await roster().expect(200);

    const byId = new Map(
      body.data.students.map((s: { studentId: string; yearPercent: number | null }) => [
        s.studentId,
        s.yearPercent,
      ]),
    );
    expect(byId.get(data.students[0]!.id)).toBe(75);
    expect(byId.get(data.students[1]!.id)).toBeNull();
    expect(byId.get(data.students[2]!.id)).toBe(75);
  });

  it('shows what the class council decided, the last term of the year first', async () => {
    const [later] = await db
      .insert(academicPeriods)
      .values({
        subSchoolId: tenant.subSchoolId,
        name: '2ème Trimestre',
        type: 'trimester',
        startDate: new Date('2026-01-05'),
        endDate: new Date('2026-03-27'),
      })
      .returning();
    const student = data.students[1]!;
    await db.insert(councilDecisions).values([
      {
        subSchoolId: tenant.subSchoolId,
        studentId: student.id,
        academicPeriodId: data.period.id,
        decision: 'Admis',
      },
      {
        subSchoolId: tenant.subSchoolId,
        studentId: student.id,
        academicPeriodId: later!.id,
        decision: 'Redouble',
      },
    ]);

    const { body } = await roster().expect(200);

    const byId = new Map(
      body.data.students.map((s: { studentId: string; councilDecision: string | null }) => [
        s.studentId,
        s.councilDecision,
      ]),
    );
    expect(byId.get(student.id)).toBe('Redouble');
    expect(byId.get(data.students[0]!.id)).toBeNull();
  });

  it('does not let a term where the council only recorded conduct replace a decision', async () => {
    const [later] = await db
      .insert(academicPeriods)
      .values({
        subSchoolId: tenant.subSchoolId,
        name: '2ème Trimestre',
        type: 'trimester',
        startDate: new Date('2026-01-05'),
        endDate: new Date('2026-03-27'),
      })
      .returning();
    const student = data.students[1]!;
    await db.insert(councilDecisions).values([
      {
        subSchoolId: tenant.subSchoolId,
        studentId: student.id,
        academicPeriodId: data.period.id,
        decision: 'Admis',
      },
      {
        subSchoolId: tenant.subSchoolId,
        studentId: student.id,
        academicPeriodId: later!.id,
        decision: '',
        warnings: 2,
      },
    ]);

    const { body } = await roster().expect(200);

    const own = body.data.students.find(
      (s: { studentId: string }) => s.studentId === student.id,
    ) as { councilDecision: string | null };
    expect(own.councilDecision).toBe('Admis');
  });
});
