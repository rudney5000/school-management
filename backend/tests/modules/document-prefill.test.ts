import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { academicPeriods, grades, students } from '@/db/schema';
import { schoolYearOf } from '@/modules/documents/collectors/bulletin.collector';
import { mentionOf } from '@/modules/documents/mention';
import { bearer } from '../setup/auth';
import { classWithGrades, directorOf } from '../setup/documents';
import {
  createParent,
  createTenant,
  createUser,
  linkParentToStudent,
  type Tenant,
} from '../setup/factories';

const app = createApp();

describe('mentionOf', () => {
  it.each([
    [100, 'Excellent'],
    [90, 'Excellent'],
    [89.9, 'La plus grande distinction'],
    [80, 'La plus grande distinction'],
    [70, 'Grande distinction'],
    [60, 'Distinction'],
    [50, 'Satisfaction'],
  ])('gives %s %% the mention %s', (percent, mention) => {
    expect(mentionOf(percent)).toBe(mention);
  });

  it('gives no mention under 50 %', () => {
    expect(mentionOf(49.9)).toBeNull();
  });
});

describe('documents: filling the fields from the student record', () => {
  let tenant: Tenant;
  let director: string;
  let data: Awaited<ReturnType<typeof classWithGrades>>;
  let studentId: string;

  beforeEach(async () => {
    tenant = await createTenant();
    director = await directorOf(tenant);
    data = await classWithGrades(tenant);
    studentId = data.students[0]!.id;
    // The prefill reads the school year in progress.
    await db
      .update(academicPeriods)
      .set({ startDate: new Date(), endDate: new Date() })
      .where(eq(academicPeriods.id, data.period.id));
  });

  const prefill = (token: string, id = studentId) =>
    request(app)
      .get(`/api/documents/prefill/${id}?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', token);

  it('gives the identity, the class, the parent and the results of the year', async () => {
    await db
      .update(students)
      .set({ birthPlace: 'Kinshasa', address: '12 avenue de la Paix' })
      .where(eq(students.id, studentId));
    const parent = await createParent(tenant.subSchoolId);
    await linkParentToStudent(parent.id, studentId);
    const student = data.students[0]!;

    const res = await prefill(director).expect(200);

    expect(res.body.data.fields).toEqual({
      studentName: `${student.firstName} ${student.lastName}`,
      birthDate: '2010-01-01',
      birthPlace: 'Kinshasa',
      gender: 'Masculin',
      address: '12 avenue de la Paix',
      enrollmentDate: '2024-09-01',
      className: data.klass.name,
      schoolYear: schoolYearOf(new Date()),
      parentName: `${parent.firstName} ${parent.lastName}`,
      percentage: '75',
      mention: 'Grande distinction',
    });
  });

  it('leaves the results empty while a grade is missing', async () => {
    await db
      .delete(grades)
      .where(and(eq(grades.studentId, studentId), eq(grades.coefficient, '2')));

    const res = await prefill(director).expect(200);

    expect(res.body.data.fields).not.toHaveProperty('percentage');
    expect(res.body.data.fields).not.toHaveProperty('mention');
    expect(res.body.data.fields).toHaveProperty('className', data.klass.name);
  });

  it('answers only the staff of the student’s school', async () => {
    const other = await createTenant();
    const stranger = (await classWithGrades(other)).students[0]!;
    await prefill(director, stranger.id).expect(404);

    const user = await createUser('student', { studentId });
    await prefill(bearer({ id: user.id, role: 'student', ...tenant })).expect(403);
  });

  it('announces the school and the signer a document will print', async () => {
    const res = await request(app)
      .get(`/api/documents/context?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', director)
      .expect(200);

    expect(res.body.data.school).toEqual({
      name: expect.stringContaining('Sub-school'),
      code: expect.any(String),
      city: expect.stringContaining('City'),
    });
    // This director account has no staff record, hence no name.
    expect(res.body.data.document).toEqual({ signerTitle: 'Le Directeur', signerName: '' });
  });

  it('refuses to announce another school', async () => {
    const other = await createTenant();

    await request(app)
      .get(`/api/documents/context?subSchoolId=${other.subSchoolId}`)
      .set('Authorization', director)
      .expect(403);
  });

  it('keeps the place of birth typed in the student form', async () => {
    const res = await request(app)
      .post('/api/students')
      .set('Authorization', director)
      .send({
        subSchoolId: tenant.subSchoolId,
        firstName: 'Awa',
        lastName: 'Kanza',
        email: 'awa.kanza@test.local',
        gender: 'female',
        dateOfBirth: '2012-05-04',
        birthPlace: 'Lubumbashi',
        enrollmentDate: '2026-09-01',
      })
      .expect(201);

    expect(res.body.data.birthPlace).toBe('Lubumbashi');
  });
});
