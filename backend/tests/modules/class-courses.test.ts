import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { classCourses, courses, grades } from '@/db/schema';
import { configureDocuments } from '@/modules/documents/documents.module';
import { bearer } from '../setup/auth';
import {
  classWithGrades,
  closePeriod,
  directorOf,
  issueBody,
  MemoryFiles,
  publishedStarter,
} from '../setup/documents';
import {
  createClass,
  createCourse,
  createEnrollment,
  createStudent,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

type Role = 'admin' | 'director' | 'secretary' | 'teacher' | 'parent' | 'student';

async function tokenFor(tenant: Tenant, role: Role) {
  const user = await createUser(role);
  return bearer({
    id: user.id,
    role,
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
}

type Row = { courseId: string; name: string; linked: boolean; coefficient: number | null };

beforeEach(() => {
  configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'https://app.example.org' });
});
afterAll(() => configureDocuments({}));

describe('the subjects of a class and their coefficients', () => {
  let tenant: Tenant;
  let director: string;
  let klass: { id: string; name: string };
  let maths: { id: string; name: string };
  let french: { id: string; name: string };

  const path = (classId = klass.id, courseId?: string) =>
    `/api/classes/${classId}/courses${courseId ? `/${courseId}` : ''}`;
  const subjects = async (classId = klass.id, token = director) =>
    (await request(app).get(path(classId)).set('Authorization', token).expect(200)).body.data as {
      class: { id: string };
      courses: Row[];
    };
  const rowOf = async (courseId: string) =>
    (await subjects()).courses.find((row) => row.courseId === courseId)!;
  const put = (courseId: string, body: object, token = director, classId = klass.id) =>
    request(app).put(path(classId, courseId)).set('Authorization', token).send(body);

  beforeEach(async () => {
    tenant = await createTenant();
    director = await tokenFor(tenant, 'director');
    klass = await createClass(tenant.subSchoolId);
    maths = await createCourse(tenant.subSchoolId);
    french = await createCourse(tenant.subSchoolId);
  });

  describe('which subjects a class has', () => {
    it('lists every subject of the school, with whether the class has it', async () => {
      const data = await subjects();

      expect(data.class.id).toBe(klass.id);
      expect(data.courses.map((c) => [c.courseId, c.linked, c.coefficient]).sort()).toEqual(
        [maths, french].map((c) => [c.id, false, null]).sort(),
      );
    });

    it('gives a subject to the class, with its coefficient', async () => {
      await put(maths.id, { coefficient: 5 }).expect(200);

      expect(await rowOf(maths.id)).toMatchObject({ linked: true, coefficient: 5 });
      expect(await rowOf(french.id)).toMatchObject({ linked: false, coefficient: null });
    });

    it('gives it with no coefficient yet, and changes it later', async () => {
      await put(maths.id, {}).expect(200);
      expect(await rowOf(maths.id)).toMatchObject({ linked: true, coefficient: null });

      await put(maths.id, { coefficient: 2.5 }).expect(200);
      expect(await rowOf(maths.id)).toMatchObject({ coefficient: 2.5 });

      await put(maths.id, { coefficient: null }).expect(200);
      expect(await rowOf(maths.id)).toMatchObject({ linked: true, coefficient: null });
    });

    it('takes a subject away from the class', async () => {
      await put(maths.id, { coefficient: 5 }).expect(200);

      await request(app)
        .delete(path(klass.id, maths.id))
        .set('Authorization', director)
        .expect(204);

      expect((await rowOf(maths.id)).linked).toBe(false);
    });

    it('keeps the subject when grades were given in it', async () => {
      const data = await classWithGrades(tenant, { closed: false });
      const [first] = await db
        .select()
        .from(classCourses)
        .where(eq(classCourses.classId, data.klass.id));

      const refused = await request(app)
        .delete(path(data.klass.id, first!.courseId))
        .set('Authorization', director)
        .expect(409);
      expect(refused.body.error.code).toBe('SUBJECT_HAS_GRADES');
    });

    it('refuses a coefficient that is not one', async () => {
      for (const coefficient of [0, -1, 100, 2.555, '2', 'deux']) {
        await put(maths.id, { coefficient }).expect(400);
      }
    });

    it('is for the admin, the director and the secretary, and read by the staff', async () => {
      for (const role of ['teacher', 'parent', 'student'] as const) {
        await put(maths.id, { coefficient: 2 }, await tokenFor(tenant, role)).expect(403);
      }
      for (const role of ['admin', 'secretary'] as const) {
        await put(maths.id, { coefficient: 2 }, await tokenFor(tenant, role)).expect(200);
      }
      for (const role of ['secretary', 'teacher', 'admin'] as const) {
        await subjects(klass.id, await tokenFor(tenant, role));
      }
      await request(app)
        .get(path())
        .set('Authorization', await tokenFor(tenant, 'parent'))
        .expect(403);
    });

    it('never reaches another school', async () => {
      const other = await createTenant();
      const theirClass = await createClass(other.subSchoolId);
      const theirCourse = await createCourse(other.subSchoolId);

      await put(maths.id, { coefficient: 2 }, director, theirClass.id).expect(404);
      await put(theirCourse.id, { coefficient: 2 }).expect(404);
      await request(app).get(path(theirClass.id)).set('Authorization', director).expect(404);
      expect(
        await db.select().from(classCourses).where(eq(classCourses.courseId, theirCourse.id)),
      ).toHaveLength(0);
    });
  });

  describe('copying the subjects of another class', () => {
    let source: { id: string };
    let science: { id: string; name: string };

    const copy = (fromClassId: string, token = director, classId = klass.id) =>
      request(app)
        .post(`${path(classId)}/copy`)
        .set('Authorization', token)
        .send({ fromClassId });
    const link = (classId: string, courseId: string, coefficient: number | null = null) =>
      db.insert(classCourses).values({
        classId,
        courseId,
        coefficient: coefficient === null ? null : coefficient.toFixed(2),
      });
    const held = async (classId = klass.id) =>
      new Map(
        (await db.select().from(classCourses).where(eq(classCourses.classId, classId))).map(
          (row) => [row.courseId, row.coefficient === null ? null : Number(row.coefficient)],
        ),
      );

    beforeEach(async () => {
      source = await createClass(tenant.subSchoolId);
      science = await createCourse(tenant.subSchoolId);
      await link(source.id, maths.id, 5);
      await link(source.id, french.id, 3);
      await link(source.id, science.id);
    });

    it('gives an empty class the subjects and the coefficients of the other', async () => {
      const res = await copy(source.id).expect(200);

      expect(res.body.data).toEqual({ added: 3, filled: 0, kept: 0, locked: 0 });
      expect(await held()).toEqual(
        new Map([
          [maths.id, 5],
          [french.id, 3],
          [science.id, null],
        ]),
      );
    });

    it('never overwrites a coefficient the class already has', async () => {
      await link(klass.id, maths.id, 2);

      const res = await copy(source.id).expect(200);

      expect(res.body.data).toEqual({ added: 2, filled: 0, kept: 1, locked: 0 });
      expect((await held()).get(maths.id)).toBe(2);
      expect((await held()).get(french.id)).toBe(3);
    });

    it('fills in a subject the class has with no coefficient yet', async () => {
      await link(klass.id, maths.id);

      const res = await copy(source.id).expect(200);

      expect(res.body.data).toMatchObject({ added: 2, filled: 1, kept: 0 });
      expect((await held()).get(maths.id)).toBe(5);
    });

    it('keeps the subjects the class has and the other does not', async () => {
      const extra = await createCourse(tenant.subSchoolId);
      await link(klass.id, extra.id, 1.5);

      await copy(source.id).expect(200);

      expect((await held()).get(extra.id)).toBe(1.5);
      expect((await held()).size).toBe(4);
    });

    it('can be done again: nothing changes the second time', async () => {
      await copy(source.id).expect(200);

      const again = await copy(source.id).expect(200);

      expect(again.body.data).toEqual({ added: 0, filled: 0, kept: 3, locked: 0 });
    });

    it('leaves alone a coefficient that a closed period already used', async () => {
      const data = await classWithGrades(tenant);
      const named = await db
        .select()
        .from(courses)
        .where(eq(courses.subSchoolId, tenant.subSchoolId));
      const math = named.find((c) => c.code === 'MATH')!;
      const other = await createClass(tenant.subSchoolId);
      await link(other.id, math.id, 4);
      await link(other.id, science.id, 2);

      const res = await copy(other.id, director, data.klass.id).expect(200);

      // Mathematics was counted by a closed period of the class: not changed. Science is new.
      expect(res.body.data).toEqual({ added: 1, filled: 0, kept: 0, locked: 1 });
      expect((await held(data.klass.id)).get(math.id)).toBeNull();
      expect((await held(data.klass.id)).get(science.id)).toBe(2);
    });

    it('refuses a class copied onto itself, and a class of another school', async () => {
      const other = await createTenant();
      const theirs = await createClass(other.subSchoolId);

      await copy(klass.id).expect(400);
      await copy(theirs.id).expect(404);
      await copy(source.id, director, theirs.id).expect(404);
      expect(await held(theirs.id)).toEqual(new Map());
    });

    it('is for the admin, the director and the secretary', async () => {
      for (const role of ['teacher', 'parent', 'student'] as const) {
        await copy(source.id, await tokenFor(tenant, role)).expect(403);
      }
      await copy(source.id, await tokenFor(tenant, 'admin')).expect(200);
      await copy(source.id, await tokenFor(tenant, 'secretary')).expect(200);
    });
  });

  describe('what a coefficient does', () => {
    it('is the one of the report card, whatever the grades were entered with', async () => {
      // The grades of the fixture carry 4 for mathematics and 2 for French.
      const data = await classWithGrades(tenant, { closed: false });
      const token = await directorOf(tenant);
      const links = await db
        .select()
        .from(classCourses)
        .where(eq(classCourses.classId, data.klass.id));
      const named = await db
        .select()
        .from(courses)
        .where(eq(courses.subSchoolId, tenant.subSchoolId));
      const idOf = (code: string) => named.find((c) => c.code === code)!.id;
      expect(links).toHaveLength(2);

      await request(app)
        .put(path(data.klass.id, idOf('MATH')))
        .set('Authorization', token)
        .send({ coefficient: 7 })
        .expect(200);
      await request(app)
        .put(path(data.klass.id, idOf('FR')))
        .set('Authorization', token)
        .send({ coefficient: 3 })
        .expect(200);
      await closePeriod(data.period.id);
      await publishedStarter(token);

      const issued = await request(app)
        .post('/api/documents/issued')
        .set('Authorization', token)
        .send({ ...issueBody(data), subSchoolId: tenant.subSchoolId })
        .expect(201);

      const byCourse = new Map(
        (issued.body.data.payload.rows as { course: string; coefficient: number }[]).map((r) => [
          r.course,
          r.coefficient,
        ]),
      );
      expect(byCourse.get('Mathématiques')).toBe(7);
      expect(byCourse.get('Français')).toBe(3);
    });

    it('falls back on the coefficient of the grades when the class set none', async () => {
      const data = await classWithGrades(tenant);
      const token = await directorOf(tenant);
      await publishedStarter(token);

      const issued = await request(app)
        .post('/api/documents/issued')
        .set('Authorization', token)
        .send({ ...issueBody(data), subSchoolId: tenant.subSchoolId })
        .expect(201);

      const byCourse = new Map(
        (issued.body.data.payload.rows as { course: string; coefficient: number }[]).map((r) => [
          r.course,
          r.coefficient,
        ]),
      );
      expect(byCourse.get('Mathématiques')).toBe(4);
      expect(byCourse.get('Français')).toBe(2);
    });

    it('becomes the coefficient of the grades given afterwards', async () => {
      const data = await classWithGrades(tenant, { closed: false });
      const token = await directorOf(tenant);
      const named = await db
        .select()
        .from(courses)
        .where(eq(courses.subSchoolId, tenant.subSchoolId));
      const math = named.find((c) => c.code === 'MATH')!;
      await request(app)
        .put(path(data.klass.id, math.id))
        .set('Authorization', token)
        .send({ coefficient: 6 })
        .expect(200);
      const student = await createStudent(tenant.subSchoolId);
      await createEnrollment(student.id, data.klass.id);

      const created = await request(app).post('/api/grades').set('Authorization', token).send({
        subSchoolId: tenant.subSchoolId,
        studentId: student.id,
        courseId: math.id,
        classId: data.klass.id,
        academicPeriodId: data.period.id,
        gradeType: 'exam',
        score: 12,
        maxScore: 20,
        coefficient: 1,
      });

      expect(created.status).toBe(201);
      const [row] = await db
        .select()
        .from(grades)
        .where(and(eq(grades.studentId, student.id), eq(grades.courseId, math.id)));
      expect(Number(row?.coefficient)).toBe(6);
    });

    it('is not changed once a period that used it is closed', async () => {
      const data = await classWithGrades(tenant);
      const token = await directorOf(tenant);
      const named = await db
        .select()
        .from(courses)
        .where(eq(courses.subSchoolId, tenant.subSchoolId));
      const math = named.find((c) => c.code === 'MATH')!;
      const change = (coefficient: number | null) =>
        request(app)
          .put(path(data.klass.id, math.id))
          .set('Authorization', token)
          .send({ coefficient });

      const refused = await change(9).expect(409);
      expect(refused.body.error.code).toBe('COEFFICIENT_LOCKED');
      // What the books already hold is not a change.
      await change(null).expect(200);
    });
  });
});
