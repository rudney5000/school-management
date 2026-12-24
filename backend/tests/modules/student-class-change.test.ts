import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { enrollments } from '@/db/schema';
import { nextSchoolYear } from '@/modules/promotions/promotions.service';
import { schoolYearOf } from '@/shared/utils/school-year';
import { bearer } from '../setup/auth';
import {
  createClass,
  createStudent,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

const NOW = schoolYearOf(new Date());
const NEXT = nextSchoolYear(NOW);
const PAST = '2020-2021';

describe('changing the class of a student', () => {
  let tenant: Tenant;
  let secretary: string;
  let past: { id: string };
  let current: { id: string };
  let next: { id: string };
  let other: { id: string };

  const enroll = (studentId: string, classId: string, schoolYear: string) =>
    db.insert(enrollments).values({ studentId, classId, schoolYear });
  const moveTo = (studentId: string, classId: string | null) =>
    request(app)
      .patch(`/api/students/${studentId}?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', secretary)
      .send({ classId })
      .expect(200);
  /** What the student has, by year: where, and whether it was archived. */
  const enrollmentsOf = async (studentId: string) =>
    new Map(
      (await db.select().from(enrollments).where(eq(enrollments.studentId, studentId))).map(
        (row) => [row.schoolYear, { classId: row.classId, archived: row.archivedAt !== null }],
      ),
    );

  beforeEach(async () => {
    tenant = await createTenant();
    const user = await createUser('secretary');
    secretary = bearer({
      id: user.id,
      role: 'secretary',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    past = await createClass(tenant.subSchoolId);
    current = await createClass(tenant.subSchoolId);
    next = await createClass(tenant.subSchoolId);
    other = await createClass(tenant.subSchoolId);
  });

  it('moves the enrollment of this year, and leaves the years before and after alone', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, past.id, PAST);
    await enroll(student.id, current.id, NOW);
    await enroll(student.id, next.id, NEXT);

    await moveTo(student.id, other.id);

    const years = await enrollmentsOf(student.id);
    expect(years.get(NOW)).toEqual({ classId: other.id, archived: false });
    expect(years.get(NEXT)).toEqual({ classId: next.id, archived: false });
    expect(years.get(PAST)).toEqual({ classId: past.id, archived: false });
  });

  it('enrolls this year a student who was only in a class of an earlier year', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, past.id, PAST);

    await moveTo(student.id, other.id);

    const years = await enrollmentsOf(student.id);
    expect(years.get(NOW)).toEqual({ classId: other.id, archived: false });
    expect(years.get(PAST)).toEqual({ classId: past.id, archived: false });
  });

  it('takes the student out of their class this year, and nothing else', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, past.id, PAST);
    await enroll(student.id, current.id, NOW);
    await enroll(student.id, next.id, NEXT);

    await moveTo(student.id, null);

    const years = await enrollmentsOf(student.id);
    expect(years.get(NOW)?.archived).toBe(true);
    expect(years.get(NEXT)).toEqual({ classId: next.id, archived: false });
    expect(years.get(PAST)).toEqual({ classId: past.id, archived: false });
  });

  it('keeps a single class this year: the others of this year are archived', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, current.id, NOW);
    await enroll(student.id, other.id, NOW);

    await moveTo(student.id, other.id);

    const rows = await db.select().from(enrollments).where(eq(enrollments.studentId, student.id));
    const active = rows.filter((row) => row.archivedAt === null);
    expect(active.map((row) => row.classId)).toEqual([other.id]);
  });

  it('takes out of every class a student who was only kept in the class of an earlier year', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, past.id, PAST);

    await moveTo(student.id, null);

    expect((await enrollmentsOf(student.id)).get(PAST)?.archived).toBe(true);
  });
});
