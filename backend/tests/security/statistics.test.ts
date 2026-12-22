import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { classes, enrollments, students } from '@/db/schema';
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

type Role = 'admin' | 'director' | 'secretary' | 'teacher' | 'parent' | 'student';

async function tokenFor(tenant: Tenant, role: Role) {
  const user = await createUser(role, {});
  return bearer({
    id: user.id,
    role,
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
}

describe('enrollment statistics', () => {
  let tenant: Tenant;
  let director: string;

  const enroll = async (
    subSchoolId: string,
    classId: string,
    options: {
      gender?: 'male' | 'female';
      status?: 'draft' | 'complete';
      schoolYear?: string;
      archived?: boolean;
    } = {},
  ) => {
    const student = await createStudent(subSchoolId);
    await db
      .update(students)
      .set({ gender: options.gender ?? 'male' })
      .where(eq(students.id, student.id));
    await db.insert(enrollments).values({
      studentId: student.id,
      classId,
      status: options.status ?? 'complete',
      ...(options.schoolYear ? { schoolYear: options.schoolYear } : {}),
      ...(options.archived ? { archivedAt: new Date() } : {}),
    });
  };

  const get = (token: string, query = '') =>
    request(app).get(`/api/statistics/enrollment${query}`).set('Authorization', token);

  beforeEach(async () => {
    tenant = await createTenant();
    director = await tokenFor(tenant, 'director');
  });

  it('counts the students of each class by gender, for the current year by default', async () => {
    const sixth = await createClass(tenant.subSchoolId);
    await db.update(classes).set({ gradeLevel: '6ème' }).where(eq(classes.id, sixth.id));
    await enroll(tenant.subSchoolId, sixth.id, { gender: 'male' });
    await enroll(tenant.subSchoolId, sixth.id, { gender: 'female' });
    await enroll(tenant.subSchoolId, sixth.id, { gender: 'female' });

    const { data } = (await get(director).expect(200)).body;

    expect(data.schoolYear).toBe(schoolYearOf(new Date()));
    expect(data.byClass).toEqual([
      { classId: sixth.id, name: sixth.name, male: 1, female: 2, total: 3 },
    ]);
    expect(data.byLevel).toEqual([
      { gradeLevel: '6ème', classes: 1, male: 1, female: 2, total: 3 },
    ]);
    expect(data.totals).toEqual({ male: 1, female: 2, total: 3 });
  });

  it('shows a class nobody joined with zeros', async () => {
    const empty = await createClass(tenant.subSchoolId);

    const { data } = (await get(director).expect(200)).body;

    expect(data.byClass).toEqual([
      { classId: empty.id, name: empty.name, male: 0, female: 0, total: 0 },
    ]);
  });

  it('leaves out drafts and archived enrollments', async () => {
    const klass = await createClass(tenant.subSchoolId);
    await enroll(tenant.subSchoolId, klass.id);
    await enroll(tenant.subSchoolId, klass.id, { status: 'draft' });
    await enroll(tenant.subSchoolId, klass.id, { archived: true });

    const { data } = (await get(director).expect(200)).body;

    expect(data.totals.total).toBe(1);
  });

  it('counts the year asked for, and only that one', async () => {
    const klass = await createClass(tenant.subSchoolId);
    await enroll(tenant.subSchoolId, klass.id, { schoolYear: '2024-2025' });
    await enroll(tenant.subSchoolId, klass.id, { schoolYear: '2024-2025', gender: 'female' });
    await enroll(tenant.subSchoolId, klass.id);

    const past = (await get(director, '?year=2024-2025').expect(200)).body.data;
    const now = (await get(director).expect(200)).body.data;

    expect(past.schoolYear).toBe('2024-2025');
    expect(past.totals).toEqual({ male: 1, female: 1, total: 2 });
    expect(now.totals.total).toBe(1);
  });

  it('never counts the classes of another school', async () => {
    const mine = await createClass(tenant.subSchoolId);
    await enroll(tenant.subSchoolId, mine.id);
    const other = await createTenant();
    const theirs = await createClass(other.subSchoolId);
    await enroll(other.subSchoolId, theirs.id);
    await enroll(other.subSchoolId, theirs.id);

    const { data } = (await get(director).expect(200)).body;

    expect(data.byClass.map((row: { classId: string }) => row.classId)).toEqual([mine.id]);
    expect(data.totals.total).toBe(1);
  });

  it('refuses a malformed year', async () => {
    await get(director, '?year=2026').expect(400);
    await get(director, '?year=2026-2028').expect(400);
  });

  it('is for the administration only', async () => {
    for (const role of ['secretary', 'teacher', 'parent', 'student'] as const) {
      await get(await tokenFor(tenant, role)).expect(403);
    }
    await get(await tokenFor(tenant, 'admin')).expect(200);
    await request(app).get('/api/statistics/enrollment').expect(401);
  });
});
