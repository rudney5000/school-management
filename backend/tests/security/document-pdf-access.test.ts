import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { certificates } from '@/db/schema';
import { bearer } from '../setup/auth';
import { classWithGrades, directorOf } from '../setup/documents';
import {
  createEnrollment,
  createParent,
  createPayment,
  createTeacherIn,
  createTenant,
  createUser,
  linkParentToStudent,
  type Tenant,
} from '../setup/factories';

const app = createApp();

type Query = Record<string, string>;

/** The older documents (document-pdf and their signature status): who may read whose. */
describe('access to the signed PDF documents', () => {
  let tenant: Tenant;
  let elsewhere: Tenant;
  let director: string;
  let outsider: string;
  let child: string;
  let other: string;
  let parent: string;
  let documents: Array<{ name: string; pdf: string; status: string; query: Query }>;
  let strangers: Array<[string, string]>;

  const tokenFor = async (
    school: Tenant,
    role: 'student' | 'parent' | 'teacher',
    links: { studentId?: string; parentId?: string; teacherId?: string },
  ) => {
    const user = await createUser(role, links);
    return bearer({
      id: user.id,
      role,
      schoolId: school.schoolId,
      subSchoolId: school.subSchoolId,
    });
  };

  const get = (path: string, query: Query, token: string) =>
    request(app).get(`/api/${path}`).query(query).set('Authorization', token);
  const pdf = (name: string, query: Query, token: string, extra: Query = {}) =>
    get(`document-pdf/${name}/pdf`, { ...query, locale: 'fr', ...extra }, token);
  const of = (name: string) => documents.find((d) => d.name === name)!;

  beforeEach(async () => {
    tenant = await createTenant();
    elsewhere = await createTenant();
    director = await directorOf(tenant);
    outsider = await directorOf(elsewhere);
    const data = await classWithGrades(tenant);
    const [first, second] = data.students;
    const subSchoolId = tenant.subSchoolId;

    child = await tokenFor(tenant, 'student', { studentId: first!.id });
    other = await tokenFor(tenant, 'student', { studentId: second!.id });
    const guardian = await createParent(subSchoolId);
    await linkParentToStudent(guardian.id, first!.id);
    parent = await tokenFor(tenant, 'parent', { parentId: guardian.id });

    const extra = await classWithGrades(elsewhere);
    const foreigner = await tokenFor(elsewhere, 'student', { studentId: extra.students[0]!.id });
    strangers = [
      ['another student of the school', other],
      ['a student of another school', foreigner],
      ['the director of another school', outsider],
    ];

    const enrollment = await createEnrollment(first!.id, (await classWithGrades(tenant)).klass.id);
    const payment = await createPayment(first!.id);
    const issuer = await createUser('director');
    const [certificate] = await db
      .insert(certificates)
      .values({
        studentId: first!.id,
        subSchoolId,
        type: 'enrollment',
        content: 'Fréquente notre école.',
        issuedBy: issuer.id,
      })
      .returning();

    const studentId = first!.id;
    documents = [
      {
        name: 'bulletin',
        pdf: 'bulletin',
        status: 'bulletin',
        query: {
          subSchoolId,
          studentId,
          classId: data.klass.id,
          academicPeriodId: data.period.id,
        },
      },
      {
        name: 'enrollment',
        pdf: 'enrollment',
        status: 'enrollment',
        query: { subSchoolId, studentId, enrollmentId: enrollment!.id },
      },
      {
        name: 'certificate',
        pdf: 'certificate',
        status: 'certificate',
        query: { subSchoolId, studentId, certificateId: certificate!.id },
      },
      {
        name: 'payment-receipt',
        pdf: 'payment-receipt',
        status: 'payment-receipt',
        query: { subSchoolId, studentId, paymentId: payment!.id },
      },
    ];
  });

  describe.each(['bulletin', 'enrollment', 'certificate'])('the %s', (name) => {
    it('is refused to anyone it does not concern', async () => {
      for (const [who, token] of strangers) {
        const res = await pdf(name, of(name).query, token);
        expect(res.status, who).toBe(403);
      }
    });

    it('still reaches the student and their parent', async () => {
      // 422: past the access check, only the signature is missing.
      await pdf(name, of(name).query, child).expect(422);
      await pdf(name, of(name).query, parent).expect(422);
    });

    it('cannot be read unsigned by a family asking for a preview', async () => {
      await pdf(name, of(name).query, child, { preview: 'true' }).expect(403);
    });
  });

  it('refuses the payment receipt to the parent of another child', async () => {
    const guardian = await createParent(tenant.subSchoolId);
    const stranger = await tokenFor(tenant, 'parent', { parentId: guardian.id });
    const { query } = of('payment-receipt');

    await pdf('payment-receipt', query, stranger).expect(403);
    await pdf('payment-receipt', query, parent).expect(422);
  });

  it.each(['bulletin', 'enrollment', 'certificate', 'payment-receipt'])(
    "refuses the %s when the student named is not the document's",
    async (name) => {
      // Their own id, with the document of someone else.
      const mine = { ...of(name).query };
      const theirs = await classWithGrades(tenant);
      const stolen = { ...mine, studentId: theirs.students[0]!.id };

      await pdf(name, stolen, director).expect(403);
    },
  );

  it('keeps the signature status from those the document does not concern', async () => {
    for (const name of ['bulletin', 'certificate']) {
      const path = `document-signatures/${name}/status`;
      await get(path, of(name).query, other).expect(403);
      await get(path, of(name).query, child).expect(200);
    }
  });

  it('still lets the school read the documents of its students', async () => {
    for (const { name, query } of documents.filter((d) => d.name !== 'payment-receipt')) {
      await pdf(name, query, director).expect(422);
    }
  });

  it('shows a teacher their own contract only', async () => {
    const mine = await createTeacherIn(tenant.subSchoolId);
    const colleague = await createTeacherIn(tenant.subSchoolId);
    const token = bearer({
      id: mine.user.id,
      role: 'teacher',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    const contract = (teacherId: string) => ({ subSchoolId: tenant.subSchoolId, teacherId });

    await pdf('teacher-contract', contract(colleague.teacher.id), token).expect(403);
    await get(
      'document-signatures/teacher-contract/status',
      contract(colleague.teacher.id),
      token,
    ).expect(403);
    await pdf('teacher-contract', contract(mine.teacher.id), token).expect(422);
    await pdf('teacher-contract', contract(mine.teacher.id), director).expect(422);
    await pdf('teacher-contract', contract(mine.teacher.id), outsider).expect(403);
  });
});
