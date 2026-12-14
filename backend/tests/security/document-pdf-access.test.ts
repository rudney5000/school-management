import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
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

type Query = Record<string, string>;

/** The report card (document-pdf and its signature status): who may read whose. */
describe('access to the signed report card', () => {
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
    ];
  });

  describe('the bulletin', () => {
    const name = 'bulletin';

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

  it("refuses the bulletin when the student named is not the document's", async () => {
    // Their own id, with the document of someone else.
    const mine = { ...of('bulletin').query };
    const theirs = await classWithGrades(tenant);
    const stolen = { ...mine, studentId: theirs.students[0]!.id };

    await pdf('bulletin', stolen, director).expect(403);
  });

  it('keeps the signature status from those the document does not concern', async () => {
    const path = 'document-signatures/bulletin/status';
    await get(path, of('bulletin').query, other).expect(403);
    await get(path, of('bulletin').query, child).expect(200);
  });

  it('still lets the school read the documents of its students', async () => {
    for (const { name, query } of documents) {
      await pdf(name, query, director).expect(422);
    }
  });
});
