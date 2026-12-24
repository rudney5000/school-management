import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { enrollments, isEnrollmentOfYear } from '@/db/schema';
import { bearer } from '../setup/auth';
import { classWithGrades } from '../setup/documents';
import {
  createClass,
  createStudent,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

describe('the students a class has in a given school year', () => {
  let tenant: Tenant;
  let a: { id: string };
  let b: { id: string };

  const enroll = (studentId: string, classId: string, schoolYear: string, archived = false) =>
    db.insert(enrollments).values({
      studentId,
      classId,
      schoolYear,
      ...(archived ? { archivedAt: new Date() } : {}),
    });
  const studentsOf = async (classId: string, year: string) =>
    (
      await db
        .select({ id: enrollments.studentId })
        .from(enrollments)
        .where(and(eq(enrollments.classId, classId), isEnrollmentOfYear(year)))
    )
      .map((row) => row.id)
      .sort();

  beforeEach(async () => {
    tenant = await createTenant();
    a = await createClass(tenant.subSchoolId);
    b = await createClass(tenant.subSchoolId);
  });

  it('keeps a class gone by its students for the years it had them', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, a.id, '2024-2025');
    await enroll(student.id, b.id, '2025-2026');

    expect(await studentsOf(a.id, '2024-2025')).toEqual([student.id]);
    expect(await studentsOf(b.id, '2024-2025')).toEqual([]);
    expect(await studentsOf(a.id, '2025-2026')).toEqual([]);
    expect(await studentsOf(b.id, '2025-2026')).toEqual([student.id]);
  });

  it('does not list in a year the students enrolled ahead of it', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, a.id, '2025-2026');
    await enroll(student.id, b.id, '2026-2027');

    expect(await studentsOf(b.id, '2025-2026')).toEqual([]);
    expect(await studentsOf(a.id, '2025-2026')).toEqual([student.id]);
  });

  it('keeps the class of the year before while a student is not enrolled again', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, a.id, '2024-2025');

    expect(await studentsOf(a.id, '2026-2027')).toEqual([student.id]);
  });

  it('lists a student whose enrollments all come after the year, entered late', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, a.id, '2026-2027');

    expect(await studentsOf(a.id, '2025-2026')).toEqual([student.id]);
  });

  it('ignores an archived enrollment, and falls back on the one before', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, a.id, '2024-2025');
    await enroll(student.id, b.id, '2025-2026', true);

    expect(await studentsOf(a.id, '2025-2026')).toEqual([student.id]);
    expect(await studentsOf(b.id, '2025-2026')).toEqual([]);
  });
});

describe('the council and the report card of a period', () => {
  let tenant: Tenant;
  let data: Awaited<ReturnType<typeof classWithGrades>>;
  let admin: string;

  beforeEach(async () => {
    tenant = await createTenant();
    data = await classWithGrades(tenant);
    const user = await createUser('admin');
    admin = bearer({
      id: user.id,
      role: 'admin',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
  });

  it('does not give a decision to a student enrolled in the class only for a later year', async () => {
    // The period is of 2025-2026; the students of the class were enrolled in it that year.
    await db
      .update(enrollments)
      .set({ schoolYear: '2025-2026' })
      .where(eq(enrollments.classId, data.klass.id));
    const ahead = await createStudent(tenant.subSchoolId);
    const before = await createClass(tenant.subSchoolId);
    await db.insert(enrollments).values([
      { studentId: ahead.id, classId: before.id, schoolYear: '2025-2026' },
      { studentId: ahead.id, classId: data.klass.id, schoolYear: '2026-2027' },
    ]);

    const res = await request(app)
      .post(`/api/council/periods/${data.period.id}/classes/${data.klass.id}/fill`)
      .set('Authorization', admin)
      .send({ decision: 'Admis' })
      .expect(200);

    // The three students of the class, not the one who is only coming in next year.
    expect(res.body.data).toEqual({ filled: 3 });
  });
});
