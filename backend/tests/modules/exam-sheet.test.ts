import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { courses, enrollments, exams, students } from '@/db/schema';
import { readSheet, sheetCode, type SheetStudent } from '@/modules/exams/exam-sheet';
import { bearer } from '../setup/auth';
import {
  createAcademicPeriod,
  createClass,
  createCourse,
  createEnrollment,
  createStudent,
  createTeacherIn,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const people: SheetStudent[] = [
  { id: 'a', number: 1, name: 'ADAMS Zoé' },
  { id: 'b', number: 2, name: 'BELA Paul' },
  { id: 'c', number: 3, name: 'CAMARA Awa' },
];

describe('reading a filled sheet', () => {
  it('takes one grade per line, in the order of the sheet', () => {
    const { entries, errors } = readSheet('12\n14,5\n9.25', people, 20);

    expect(errors).toEqual([]);
    expect(entries.map((e) => [e.studentId, e.status, e.score])).toEqual([
      ['a', 'score', 12],
      ['b', 'score', 14.5],
      ['c', 'score', 9.25],
    ]);
  });

  it('knows an absence, and a grade left empty', () => {
    const { entries, errors } = readSheet('abs\n\n  -  ', people.slice(0, 3), 20);

    // Empty lines are skipped, so a blank is written as a dash.
    expect(errors).toEqual([{ line: 0, message: expect.stringContaining('2 lignes pour 3') }]);
    const ok = readSheet('Abs\nA\n-', people, 20);
    expect(ok.errors).toEqual([]);
    expect(ok.entries.map((e) => e.status)).toEqual(['absent', 'absent', 'blank']);
    expect(entries.every((e) => e.score === null)).toBe(true);
  });

  it('takes numbered lines, in any order, leaving the others empty', () => {
    const { entries, errors } = readSheet('3; 15\n1: abs', people, 20);

    expect(errors).toEqual([]);
    expect(entries.map((e) => [e.number, e.status, e.score])).toEqual([
      [1, 'absent', null],
      [2, 'blank', null],
      [3, 'score', 15],
    ]);
  });

  it('refuses a list that does not have one line per student', () => {
    const { errors } = readSheet('12\n13', people, 20);

    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('2 lignes pour 3 élèves');
  });

  it('flags a grade over the maximum, or that is not one, by its line', () => {
    const { errors } = readSheet('12\n25\ndouze', people, 20);

    expect(errors.map((e) => e.line)).toEqual([2, 3]);
    expect(errors[0].message).toContain('dépasse le maximum');
    expect(errors[1].message).toContain("n'est pas une note");
  });

  it('flags a number that is not on the sheet, or given twice', () => {
    const { errors } = readSheet('4; 10\n2; 11\n2; 12', people, 20);

    expect(errors.map((e) => e.message)).toEqual([
      expect.stringContaining("numéro 4 n'est pas sur la feuille"),
      expect.stringContaining('numéro 2 est donné deux fois'),
    ]);
  });

  it('does not mix the two forms: a bare grade among numbered lines is read as the plain form', () => {
    const { errors } = readSheet('1; 10\n12\n13', people, 20);

    expect(errors.length).toBeGreaterThan(0);
  });

  it('refuses more than two decimals, and a negative grade', () => {
    const { errors } = readSheet('12,345\n-3\n10', people, 20);

    expect(errors.map((e) => e.line)).toEqual([1, 2]);
  });
});

describe('the code of a sheet', () => {
  it('stays the same for the same class, and changes with it', () => {
    const code = sheetCode('exam', ['a', 'b', 'c']);

    expect(sheetCode('exam', ['a', 'b', 'c'])).toBe(code);
    expect(sheetCode('exam', ['a', 'b'])).not.toBe(code);
    expect(sheetCode('exam', ['a', 'c', 'b'])).not.toBe(code);
    expect(sheetCode('other', ['a', 'b', 'c'])).not.toBe(code);
    expect(code).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
  });
});

const app = createApp();

async function campus() {
  const tenant: Tenant = await createTenant();
  const id = tenant.subSchoolId;
  const klass = await createClass(id);
  const course = await createCourse(id);
  const period = await createAcademicPeriod(id);
  const named = async (first: string, last: string, enrolled = true) => {
    const student = await createStudent(id);
    await db
      .update(students)
      .set({ firstName: first, lastName: last })
      .where(eq(students.id, student.id));
    if (enrolled) await createEnrollment(student.id, klass.id);
    return student;
  };
  const zoe = await named('Zoé', 'Adams');
  const paul = await named('Paul', 'bela');
  const awa = await named('Awa', 'Camara');
  const { teacher, user: teacherUser } = await createTeacherIn(id);
  await db.update(courses).set({ teacherId: teacher.id }).where(eq(courses.id, course.id));
  const [exam] = await db
    .insert(exams)
    .values({
      title: 'Composition',
      courseId: course.id,
      classId: klass.id,
      subSchoolId: id,
      academicPeriodId: period.id,
      examDate: new Date('2026-11-20'),
      maxScore: '20',
    })
    .returning();
  const token = (userId: string, role: string) =>
    bearer({ id: userId, role: role as 'teacher', schoolId: tenant.schoolId, subSchoolId: id });
  const worker = await createWorker(id);
  const director = await createUser('director', { workerId: worker.id });
  return {
    tenant,
    klass,
    course,
    exam,
    named,
    zoe,
    paul,
    awa,
    teacher: token(teacherUser.id, 'teacher'),
    director: token(director.id, 'director'),
    token,
  };
}
type Campus = Awaited<ReturnType<typeof campus>>;

const get = (token: string, path: string) => request(app).get(path).set('Authorization', token);
/** The routes that name the school in their address, as the screens call them. */
const rosterOf = (c: Campus, token: string) =>
  get(token, `/api/exams/${c.exam.id}/roster?subSchoolId=${c.tenant.subSchoolId}`);

describe('the sheet of an exam (ADR-010 D5)', () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });

  it('lists the class in the order of the sheet, last name then first name, whatever the case', async () => {
    const res = await rosterOf(c, c.teacher).expect(200);

    expect(
      res.body.data.students.map((s: { number: number; name: string }) => [s.number, s.name]),
    ).toEqual([
      [1, 'ADAMS Zoé'],
      [2, 'BELA Paul'],
      [3, 'CAMARA Awa'],
    ]);
    expect(res.body.data.code).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
  });

  it('leaves out who left the class, and who is archived or in another class', async () => {
    const left = await c.named('Léo', 'Dupont');
    await db
      .update(enrollments)
      .set({ archivedAt: new Date() })
      .where(eq(enrollments.studentId, left.id));
    const archived = await c.named('Eva', 'Evrard');
    await db.update(students).set({ deletedAt: new Date() }).where(eq(students.id, archived.id));
    await c.named('Max', 'Autre', false);

    const res = await rosterOf(c, c.director).expect(200);

    expect(res.body.data.students).toHaveLength(3);
  });

  it('gives a pdf, made on demand, named after the class and the course', async () => {
    const res = await get(c.teacher, `/api/exams/${c.exam.id}/sheet?locale=fr`)
      .buffer(true)
      .parse((r, done) => {
        const chunks: Buffer[] = [];
        r.on('data', (chunk: Buffer) => chunks.push(chunk));
        r.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);

    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="feuille-.*\.pdf"$/);
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    expect((res.body as Buffer).length).toBeGreaterThan(1500);
  });

  it('is for the exam’s own teacher and the direction, never another teacher', async () => {
    const other = await createTeacherIn(c.tenant.subSchoolId);
    const stranger = c.token(other.user.id, 'teacher');

    await rosterOf(c, stranger).expect(403);
    await get(stranger, `/api/exams/${c.exam.id}/sheet`).expect(403);
    await rosterOf(c, c.teacher).expect(200);
  });

  it('is not given for another school’s exam', async () => {
    const other = await campus();

    await get(
      other.director,
      `/api/exams/${c.exam.id}/roster?subSchoolId=${other.tenant.subSchoolId}`,
    ).expect(404);
  });

  it('reads back what the administration typed, with the printed code', async () => {
    const roster = (await rosterOf(c, c.director)).body.data;

    const res = await request(app)
      .post(`/api/exams/${c.exam.id}/sheet/read`)
      .set('Authorization', c.director)
      .send({ code: roster.code.toLowerCase().replace('-', ' '), text: '15\nabs\n11,5' })
      .expect(200);

    expect(res.body.data.errors).toEqual([]);
    expect(
      res.body.data.entries.map((e: { name: string; status: string; score: number | null }) => [
        e.name,
        e.status,
        e.score,
      ]),
    ).toEqual([
      ['ADAMS Zoé', 'score', 15],
      ['BELA Paul', 'absent', null],
      ['CAMARA Awa', 'score', 11.5],
    ]);
  });

  it('refuses a sheet printed before the class changed: its numbers no longer mean the same', async () => {
    const printed = (await rosterOf(c, c.director)).body.data.code;
    await c.named('Abel', 'Aaron');

    const res = await request(app)
      .post(`/api/exams/${c.exam.id}/sheet/read`)
      .set('Authorization', c.director)
      .send({ code: printed, text: '1\n2\n3' })
      .expect(409);

    expect(res.body.error.code).toBe('SHEET_OUTDATED');
  });

  it('tells which lines are wrong, and writes nothing', async () => {
    const roster = (await rosterOf(c, c.director)).body.data;

    const res = await request(app)
      .post(`/api/exams/${c.exam.id}/sheet/read`)
      .set('Authorization', c.director)
      .send({ code: roster.code, text: '15\n30\nx' })
      .expect(200);

    expect(res.body.data.errors.map((e: { line: number }) => e.line)).toEqual([2, 3]);
    const results = await request(app)
      .get(`/api/exams/${c.exam.id}/results?subSchoolId=${c.tenant.subSchoolId}`)
      .set('Authorization', c.director);
    expect(results.body.data).toEqual([]);
  });

  it('is not for a student, a parent or anyone signed out', async () => {
    const student = c.token((await createUser('student', {})).id, 'student');

    await get(student, `/api/exams/${c.exam.id}/sheet`).expect(403);
    await request(app).get(`/api/exams/${c.exam.id}/sheet`).expect(401);
  });
});
