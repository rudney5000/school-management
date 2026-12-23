import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { attachments, enrollments, issuedDocuments, subSchools } from '@/db/schema';
import { configureDocuments } from '@/modules/documents/documents.module';
import { bearer } from '../setup/auth';
import { MemoryFiles } from '../setup/documents';
import {
  createClass,
  createEnrollment,
  createParent,
  createStudent,
  createTenant,
  createUser,
  linkParentToStudent,
} from '../setup/factories';

const app = createApp();

const REQUIRED = [
  'birth_certificate',
  'medical_certificate',
  'previous_report',
  'student_photo',
] as const;

let files: MemoryFiles;

beforeEach(() => {
  files = new MemoryFiles();
  configureDocuments({ files, verifyBaseUrl: 'https://app.example.org' });
});
afterAll(() => configureDocuments({}));

async function publishedEnrollmentTemplate(token: string) {
  const created = await request(app)
    .post('/api/documents/templates')
    .set('Authorization', token)
    .send({
      documentType: 'enrollment',
      name: "Fiche d'inscription",
      starter: 'enrollment-fiche',
    })
    .expect(201);
  await request(app)
    .post(`/api/documents/templates/${created.body.data.id}/publish`)
    .set('Authorization', token)
    .send({ note: 'Première version' })
    .expect(201);
}

async function validatedPieces(enrollmentId: string, subSchoolId: string, userId: string) {
  await db.insert(attachments).values(
    REQUIRED.map((category) => ({
      attachableType: 'enrollment' as const,
      attachableId: enrollmentId,
      category,
      key: `schools/${subSchoolId}/enrollments/${enrollmentId}/${category}.pdf`,
      filename: `${category}.pdf`,
      mimeType: 'application/pdf',
      size: 100,
      uploadedBy: userId,
      status: 'validated' as const,
      validatedBy: userId,
      validatedAt: new Date(),
    })),
  );
}

describe('the fiche d’inscription as an issued document', () => {
  it('is refused until every required piece is validated, then issued from its template', async () => {
    const tenant = await createTenant();
    const director = await createUser('director');
    const token = bearer({
      id: director.id,
      email: director.email ?? undefined,
      role: 'director',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    await publishedEnrollmentTemplate(token);

    const klass = await createClass(tenant.subSchoolId);
    const student = await createStudent(tenant.subSchoolId);
    const enrollment = await createEnrollment(student.id, klass.id);
    await db
      .update(enrollments)
      .set({ enrollmentDate: new Date('2025-09-01'), schoolYear: '2025-2026' })
      .where(eq(enrollments.id, enrollment.id));
    const parent = await createParent(tenant.subSchoolId);
    await linkParentToStudent(parent.id, student.id);

    const body = {
      type: 'enrollment',
      subSchoolId: tenant.subSchoolId,
      params: { studentId: student.id, enrollmentId: enrollment.id },
    };

    const missing = await request(app)
      .post('/api/documents/issued')
      .set('Authorization', token)
      .send(body)
      .expect(422);
    expect(missing.body.error.code).toBe('DOCUMENTS_INCOMPLETE');

    await validatedPieces(enrollment.id, tenant.subSchoolId, director.id);

    // A preview uses the real data and stores nothing.
    const preview = await request(app)
      .post('/api/documents/preview')
      .set('Authorization', token)
      .send(body)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(preview.headers['content-type']).toBe('application/pdf');
    expect((preview.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    expect(await db.select().from(issuedDocuments)).toHaveLength(0);

    const issued = await request(app)
      .post('/api/documents/issued')
      .set('Authorization', token)
      .send(body)
      .expect(201);
    const doc = issued.body.data;

    const [subSchool] = await db
      .select()
      .from(subSchools)
      .where(eq(subSchools.id, tenant.subSchoolId));
    expect(doc.number).toBe(`${subSchool!.code}-INS-2025-2026-000001`);
    expect(doc.payload).toMatchObject({
      student: { fullName: `${student.firstName} ${student.lastName}` },
      class: { name: klass.name },
      parent: { fullName: `${parent.firstName} ${parent.lastName}` },
      enrollment: { id: enrollment.id, date: '2025-09-01', schoolYear: '2025-2026' },
    });

    // The family finds it, and downloads the frozen PDF.
    const studentUser = await createUser('student', { studentId: student.id });
    const family = bearer({
      id: studentUser.id,
      email: studentUser.email ?? undefined,
      role: 'student',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    const mine = await request(app)
      .get('/api/documents/mine')
      .set('Authorization', family)
      .expect(200);
    expect(mine.body.data).toEqual([
      expect.objectContaining({ id: doc.id, documentType: 'enrollment' }),
    ]);
    const pdf = await request(app)
      .get(`/api/documents/mine/${doc.id}/pdf`)
      .set('Authorization', family)
      .expect(200);
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('does not ask for the pieces again when the student comes back for another year', async () => {
    const tenant = await createTenant();
    const director = await createUser('director');
    const token = bearer({
      id: director.id,
      email: director.email ?? undefined,
      role: 'director',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    await publishedEnrollmentTemplate(token);

    const klass = await createClass(tenant.subSchoolId);
    const student = await createStudent(tenant.subSchoolId);
    // Their first enrollment last year, then the one the year-end promotion made.
    await db
      .insert(enrollments)
      .values({ studentId: student.id, classId: klass.id, schoolYear: '2025-2026' });
    const [again] = await db
      .insert(enrollments)
      .values({ studentId: student.id, classId: klass.id, schoolYear: '2026-2027' })
      .returning();
    const parent = await createParent(tenant.subSchoolId);
    await linkParentToStudent(parent.id, student.id);

    await request(app)
      .post('/api/documents/issued')
      .set('Authorization', token)
      .send({
        type: 'enrollment',
        subSchoolId: tenant.subSchoolId,
        params: { studentId: student.id, enrollmentId: again!.id },
      })
      .expect(201);
  });

  it('still asks for the pieces when the earlier enrollment was archived', async () => {
    const tenant = await createTenant();
    const director = await createUser('director');
    const token = bearer({
      id: director.id,
      email: director.email ?? undefined,
      role: 'director',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    await publishedEnrollmentTemplate(token);

    const klass = await createClass(tenant.subSchoolId);
    const student = await createStudent(tenant.subSchoolId);
    await db.insert(enrollments).values({
      studentId: student.id,
      classId: klass.id,
      schoolYear: '2025-2026',
      archivedAt: new Date(),
    });
    const [first] = await db
      .insert(enrollments)
      .values({ studentId: student.id, classId: klass.id, schoolYear: '2026-2027' })
      .returning();

    const res = await request(app)
      .post('/api/documents/issued')
      .set('Authorization', token)
      .send({
        type: 'enrollment',
        subSchoolId: tenant.subSchoolId,
        params: { studentId: student.id, enrollmentId: first!.id },
      })
      .expect(422);
    expect(res.body.error.code).toBe('DOCUMENTS_INCOMPLETE');
  });

  it('prints the school year of the enrollment, not the day it was created', async () => {
    const tenant = await createTenant();
    const director = await createUser('director');
    const token = bearer({
      id: director.id,
      email: director.email ?? undefined,
      role: 'director',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    await publishedEnrollmentTemplate(token);

    const klass = await createClass(tenant.subSchoolId);
    const student = await createStudent(tenant.subSchoolId);
    // Created today by the year-end promotion, for a year that has not started.
    await db
      .insert(enrollments)
      .values({ studentId: student.id, classId: klass.id, schoolYear: '2039-2040' });
    const [next] = await db
      .insert(enrollments)
      .values({ studentId: student.id, classId: klass.id, schoolYear: '2040-2041' })
      .returning();
    const parent = await createParent(tenant.subSchoolId);
    await linkParentToStudent(parent.id, student.id);

    const issued = await request(app)
      .post('/api/documents/issued')
      .set('Authorization', token)
      .send({
        type: 'enrollment',
        subSchoolId: tenant.subSchoolId,
        params: { studentId: student.id, enrollmentId: next!.id },
      })
      .expect(201);

    expect(issued.body.data.payload.enrollment.schoolYear).toBe('2040-2041');
    expect(issued.body.data.number).toContain('-INS-2040-2041-');
  });
});
