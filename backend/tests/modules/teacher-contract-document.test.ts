import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { attachments, issuedDocuments, subSchools, teacherSchools } from '@/db/schema';
import { configureDocuments } from '@/modules/documents/documents.module';
import { bearer } from '../setup/auth';
import { MemoryFiles } from '../setup/documents';
import { createTeacherIn, createTenant, createUser } from '../setup/factories';

const app = createApp();

const REQUIRED = [
  'identity_document',
  'diploma',
  'criminal_record',
  'teacher_photo',
  'resume',
  'medical_certificate',
] as const;

beforeEach(() => {
  configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
});
afterAll(() => configureDocuments({}));

async function headOfSchool() {
  const tenant = await createTenant();
  const director = await createUser('director');
  const token = bearer({
    id: director.id,
    email: director.email ?? undefined,
    role: 'director',
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
  const created = await request(app)
    .post('/api/documents/templates')
    .set('Authorization', token)
    .send({
      documentType: 'teacher_contract',
      name: "Contrat d'enseignant",
      starter: 'teacher-contract',
    })
    .expect(201);
  await request(app)
    .post(`/api/documents/templates/${created.body.data.id}/publish`)
    .set('Authorization', token)
    .send({ note: 'Première version' })
    .expect(201);
  return { tenant, director, token };
}

async function validatedPieces(teacherId: string, subSchoolId: string, userId: string) {
  await db.insert(attachments).values(
    REQUIRED.map((category) => ({
      attachableType: 'teacher' as const,
      attachableId: teacherId,
      category,
      key: `schools/${subSchoolId}/teachers/${teacherId}/${category}.pdf`,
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

describe('the teacher contract as an issued document', () => {
  it('is refused until the dossier is complete, then issued from the teacher’s assignment', async () => {
    const { tenant, director, token } = await headOfSchool();
    const { teacher } = await createTeacherIn(tenant.subSchoolId);
    await db
      .update(teacherSchools)
      .set({
        contractType: 'fixed_term',
        contractEndDate: '2021-07-31',
        salary: '450000.00',
        weeklyHours: 20,
        subjectsTaught: 'Mathématiques, Physique',
        qualification: 'Licence en mathématiques',
      })
      .where(eq(teacherSchools.teacherId, teacher.id));

    const body = {
      type: 'teacher_contract',
      subSchoolId: tenant.subSchoolId,
      params: { teacherId: teacher.id },
    };

    const missing = await request(app)
      .post('/api/documents/issued')
      .set('Authorization', token)
      .send(body)
      .expect(422);
    expect(missing.body.error.code).toBe('DOCUMENTS_INCOMPLETE');

    await validatedPieces(teacher.id, tenant.subSchoolId, director.id);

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
    // Hired in September 2020: the 2020-2021 school year.
    expect(doc.number).toBe(`${subSchool!.code}-CTR-2020-2021-000001`);
    expect(doc.payload).toMatchObject({
      teacher: { id: teacher.id, fullName: `${teacher.firstName} ${teacher.lastName}` },
      contract: {
        type: 'fixed_term',
        typeLabel: 'à durée déterminée',
        hireDate: '2020-09-01',
        endDate: '2021-07-31',
        salary: 450000,
        weeklyHours: 20,
        subjects: 'Mathématiques, Physique',
        schoolYear: '2020-2021',
      },
    });

    const pdf = await request(app)
      .get(`/api/documents/issued/${doc.id}/pdf`)
      .set('Authorization', token)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('reads a teacher of another school as not found', async () => {
    const { tenant, token } = await headOfSchool();
    const other = await createTenant();
    const { teacher } = await createTeacherIn(other.subSchoolId);

    const refused = await request(app)
      .post('/api/documents/issued')
      .set('Authorization', token)
      .send({
        type: 'teacher_contract',
        subSchoolId: tenant.subSchoolId,
        params: { teacherId: teacher.id },
      })
      .expect(404);
    expect(refused.body.error.code).toBe('NOT_FOUND');
  });
});
