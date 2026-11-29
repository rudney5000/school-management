import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { enrollments } from '@/db/schema';
import { bearer } from '../setup/auth';
import {
  createClass,
  createEnrollment,
  createStudent,
  createTenant,
  type Tenant,
} from '../setup/factories';

const app = createApp();

const adminOf = (tenant: Tenant) =>
  bearer({
    id: crypto.randomUUID(),
    email: 'admin@test.local',
    role: 'admin',
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });

describe('removing an enrollment archives it (ADR-011)', () => {
  let tenant: Tenant;

  beforeEach(async () => {
    tenant = await createTenant();
  });

  it('keeps the row, archived, instead of deleting it', async () => {
    const student = await createStudent(tenant.subSchoolId);
    const klass = await createClass(tenant.subSchoolId);
    const enrollment = await createEnrollment(student.id, klass.id);

    await request(app)
      .delete(`/api/enrollments/${enrollment.id}`)
      .set('Authorization', adminOf(tenant))
      .expect(204);

    const [row] = await db.select().from(enrollments).where(eq(enrollments.id, enrollment.id));
    expect(row).toBeDefined();
    expect(row.archivedAt).toBeInstanceOf(Date);
  });

  it('hides an archived enrollment from the list and by id', async () => {
    const student = await createStudent(tenant.subSchoolId);
    const klass = await createClass(tenant.subSchoolId);
    const archived = await createEnrollment(student.id, klass.id);
    const other = await createEnrollment((await createStudent(tenant.subSchoolId)).id, klass.id);

    await request(app)
      .delete(`/api/enrollments/${archived.id}`)
      .set('Authorization', adminOf(tenant))
      .expect(204);

    const list = await request(app)
      .get('/api/enrollments')
      .set('Authorization', adminOf(tenant))
      .expect(200);
    expect(list.body.data.map((e: { id: string }) => e.id)).toEqual([other.id]);

    await request(app)
      .get(`/api/enrollments/${archived.id}`)
      .set('Authorization', adminOf(tenant))
      .expect(404);

    // Removing it again finds nothing to remove.
    await request(app)
      .delete(`/api/enrollments/${archived.id}`)
      .set('Authorization', adminOf(tenant))
      .expect(404);
  });

  it('lets the student be enrolled in the same class again', async () => {
    const student = await createStudent(tenant.subSchoolId);
    const klass = await createClass(tenant.subSchoolId);
    const first = await createEnrollment(student.id, klass.id);

    await request(app)
      .delete(`/api/enrollments/${first.id}`)
      .set('Authorization', adminOf(tenant))
      .expect(204);

    const again = await request(app)
      .post('/api/enrollments')
      .set('Authorization', adminOf(tenant))
      .send({ studentId: student.id, classId: klass.id })
      .expect(201);
    expect(again.body.data.id).not.toBe(first.id);

    const rows = await db.select().from(enrollments).where(eq(enrollments.studentId, student.id));
    expect(rows).toHaveLength(2);
  });

  it('still refuses two active enrollments of a student in the same class', async () => {
    const student = await createStudent(tenant.subSchoolId);
    const klass = await createClass(tenant.subSchoolId);
    await createEnrollment(student.id, klass.id);

    await expect(createEnrollment(student.id, klass.id)).rejects.toThrow();
  });
});
