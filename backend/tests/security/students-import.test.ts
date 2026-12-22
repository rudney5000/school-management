import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { enrollments, students } from '@/db/schema';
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
  const user = await createUser(role);
  return bearer({ id: user.id, role, schoolId: tenant.schoolId, subSchoolId: tenant.subSchoolId });
}

/** A birth date that stays a student's whenever the test runs: this many years ago, in March. */
const born = (yearsAgo: number, day = '12') =>
  `${new Date().getUTCFullYear() - yearsAgo}-03-${day}`;
/** The same, written day first as a school writes it. */
const written = (yearsAgo: number, day = '12') =>
  `${day}/03/${new Date().getUTCFullYear() - yearsAgo}`;

const HEADERS = ['Nom', 'Postnom', 'Prénom', 'Sexe', 'Date de naissance', 'Classe'];

describe('importing a school list of students', () => {
  let tenant: Tenant;
  let secretary: string;
  let klass: { id: string; name: string };

  const send = (token: string, body: object) =>
    request(app)
      .post('/api/students/import')
      .set('Authorization', token)
      .send({ subSchoolId: tenant.subSchoolId, ...body });
  const list = (rows: string[][], headers = HEADERS) => ({ table: { headers, rows } });
  const stored = async () =>
    db.select().from(students).where(eq(students.subSchoolId, tenant.subSchoolId));

  beforeEach(async () => {
    tenant = await createTenant();
    secretary = await tokenFor(tenant, 'secretary');
    klass = await createClass(tenant.subSchoolId);
  });

  describe('a first look', () => {
    it('says what would happen, row by row, and creates nothing', async () => {
      const res = await send(secretary, {
        dryRun: true,
        ...list([
          ['Mukendi', 'Ilunga', 'Grace', 'F', written(12), ''],
          ['Kabila', '', 'Marie', 'M', written(10), ''],
        ]),
      }).expect(200);

      expect(res.body.data.summary).toEqual({ ok: 2, duplicate: 0, error: 0 });
      expect(res.body.data.imported).toBe(0);
      expect(res.body.data.rows[0]).toMatchObject({
        line: 2,
        status: 'ok',
        student: {
          lastName: 'Mukendi Ilunga',
          firstName: 'Grace',
          gender: 'female',
          dateOfBirth: born(12),
        },
      });
      expect(await stored()).toEqual([]);
    });

    it('is what the screen asks first: a body without `dryRun` creates nothing either', async () => {
      await send(secretary, list([['Mukendi', '', 'Grace', 'F', written(12), '']])).expect(200);

      expect(await stored()).toEqual([]);
    });

    it('names the columns it read and the ones it left alone', async () => {
      const res = await send(secretary, {
        ...list(
          [['Mukendi', 'Grace', 'F', written(12), 'x']],
          ['Nom', 'Prénom', 'Sexe', 'Né(e) le', 'Remarques'],
        ),
      }).expect(200);

      expect(res.body.data.columns.map((c: { field: string | null }) => c.field)).toEqual([
        'lastName',
        'firstName',
        'gender',
        'dateOfBirth',
        null,
      ]);
    });

    it('says which needed column is missing, and refuses to create without it', async () => {
      const table = list(
        [['Mukendi', 'Grace', written(12)]],
        ['Nom', 'Prénom', 'Date de naissance'],
      );

      const look = await send(secretary, { ...table, dryRun: true }).expect(200);
      expect(look.body.data.missing).toEqual(['gender']);
      expect(look.body.data.rows).toEqual([]);

      await send(secretary, { ...table, dryRun: false }).expect(400);
      expect(await stored()).toEqual([]);
    });
  });

  describe('creating', () => {
    it('creates the students that are fine, with what the list says, and no email needed', async () => {
      const res = await send(secretary, {
        dryRun: false,
        classId: klass.id,
        ...list([
          ['Mukendi', 'Ilunga', 'Grace', 'Féminin', written(12), ''],
          ['Kabila', '', 'Marie', 'garçon', written(10, '01'), ''],
        ]),
      }).expect(200);

      expect(res.body.data.imported).toBe(2);
      const rows = await stored();
      expect(rows).toHaveLength(2);
      const grace = rows.find((s) => s.firstName === 'Grace')!;
      expect(grace).toMatchObject({
        lastName: 'Mukendi Ilunga',
        gender: 'female',
        dateOfBirth: born(12),
        email: null,
        isActive: true,
      });
      expect(rows.find((s) => s.firstName === 'Marie')).toMatchObject({
        gender: 'male',
        dateOfBirth: born(10, '01'),
      });
    });

    it('enrols them in the class chosen, or in the class the row names', async () => {
      const other = await createClass(tenant.subSchoolId);
      await send(secretary, {
        dryRun: false,
        classId: klass.id,
        ...list([
          ['Mukendi', '', 'Grace', 'F', written(12), ''],
          ['Kabila', '', 'Marie', 'F', written(11), other.name.toUpperCase()],
        ]),
      }).expect(200);

      const byStudent = new Map(
        (await db.select().from(enrollments)).map((e) => [e.studentId, e.classId]),
      );
      const rows = await stored();
      expect(byStudent.get(rows.find((s) => s.firstName === 'Grace')!.id)).toBe(klass.id);
      expect(byStudent.get(rows.find((s) => s.firstName === 'Marie')!.id)).toBe(other.id);
    });

    it('leaves a student with no class when neither the screen nor the row gives one', async () => {
      await send(secretary, {
        dryRun: false,
        ...list([['Mukendi', '', 'Grace', 'F', written(12), '']]),
      }).expect(200);

      expect(await db.select().from(enrollments)).toEqual([]);
      expect(await stored()).toHaveLength(1);
    });

    it('reads the optional columns: place, email, phone, address, date of enrolment', async () => {
      await send(secretary, {
        dryRun: false,
        ...list(
          [
            [
              'Mukendi',
              'Grace',
              'F',
              written(12),
              'Brazzaville',
              'Grace@Example.org',
              '+242 06 123 45 67',
              'Rue 5',
              '05/09/2026',
            ],
          ],
          [
            'Nom',
            'Prénom',
            'Sexe',
            'Date de naissance',
            'Lieu de naissance',
            'Email',
            'Téléphone',
            'Adresse',
            "Date d'inscription",
          ],
        ),
      }).expect(200);

      expect((await stored())[0]).toMatchObject({
        birthPlace: 'Brazzaville',
        email: 'grace@example.org',
        phone: '+242061234567',
        address: 'Rue 5',
        enrollmentDate: '2026-09-05',
      });
    });

    it('reads a CSV file as it comes out of a spreadsheet: BOM, semicolons, quotes', async () => {
      const csv = [
        '﻿Nom;Prénom;Sexe;Date de naissance;Adresse',
        `"Ngoy; fils";Grace;F;${written(12)};"Rue ""A"", n° 4"`,
      ].join('\r\n');

      await send(secretary, { dryRun: false, csv }).expect(200);

      expect((await stored())[0]).toMatchObject({
        lastName: 'Ngoy; fils',
        address: 'Rue "A", n° 4',
      });
    });
  });

  describe('rows that are not fine', () => {
    const problems = async (row: string[], headers = HEADERS) => {
      const res = await send(secretary, { dryRun: true, ...list([row], headers) }).expect(200);
      return res.body.data.rows[0] as { status: string; problems: Array<Record<string, string>> };
    };

    it.each([
      [
        'no last name',
        ['', '', 'Grace', 'F', written(12), ''],
        { code: 'required', field: 'lastName' },
      ],
      [
        'no first name',
        ['Mukendi', '', '', 'F', written(12), ''],
        { code: 'required', field: 'firstName' },
      ],
      [
        'no sex',
        ['Mukendi', '', 'Grace', '', written(12), ''],
        { code: 'required', field: 'gender' },
      ],
      [
        'an unknown sex',
        ['Mukendi', '', 'Grace', 'enfant', written(12), ''],
        { code: 'invalidGender', value: 'enfant' },
      ],
      [
        'no birth date',
        ['Mukendi', '', 'Grace', 'F', '', ''],
        { code: 'required', field: 'dateOfBirth' },
      ],
      [
        'a day that does not exist',
        ['Mukendi', '', 'Grace', 'F', '31/02/2012', ''],
        { code: 'invalidDate', field: 'dateOfBirth', value: '31/02/2012' },
      ],
      [
        'a birth date in words',
        ['Mukendi', '', 'Grace', 'F', '12 mars 2012', ''],
        { code: 'invalidDate', field: 'dateOfBirth', value: '12 mars 2012' },
      ],
      [
        'a student of 80',
        ['Mukendi', '', 'Grace', 'F', written(80), ''],
        { code: 'implausibleDate' },
      ],
      ['a baby', ['Mukendi', '', 'Grace', 'F', written(0), ''], { code: 'implausibleDate' }],
      [
        'a class that does not exist',
        ['Mukendi', '', 'Grace', 'F', written(12), 'Terminale Z'],
        { code: 'unknownClass', value: 'Terminale Z' },
      ],
    ])('flags %s', async (_name, row, expected) => {
      const result = await problems(row);

      expect(result.status).toBe('error');
      expect(result.problems).toContainEqual(expect.objectContaining(expected));
    });

    it('flags a bad email, a bad phone, and a name too long', async () => {
      const headers = ['Nom', 'Prénom', 'Sexe', 'Date de naissance', 'Email', 'Téléphone'];

      const email = await problems(
        ['Mukendi', 'Grace', 'F', written(12), 'pas-un-mail', ''],
        headers,
      );
      const phone = await problems(['Mukendi', 'Grace', 'F', written(12), '', 'abc'], headers);
      const long = await problems(['x'.repeat(101), 'Grace', 'F', written(12), '', ''], headers);

      expect(email.problems).toContainEqual({ code: 'invalidEmail', value: 'pas-un-mail' });
      expect(phone.problems).toContainEqual({ code: 'invalidPhone', value: 'abc' });
      expect(long.problems).toContainEqual({ code: 'tooLong', field: 'lastName' });
    });

    it('imports the good rows and leaves the bad ones, with nothing half written', async () => {
      const res = await send(secretary, {
        dryRun: false,
        ...list([
          ['Mukendi', '', 'Grace', 'F', written(12), ''],
          ['Kabila', '', 'Marie', 'enfant', written(11), ''],
          ['Ngoy', '', 'Paul', 'M', written(10), ''],
        ]),
      }).expect(200);

      expect(res.body.data.summary).toEqual({ ok: 2, duplicate: 0, error: 1 });
      expect(res.body.data.imported).toBe(2);
      expect((await stored()).map((s) => s.firstName).sort()).toEqual(['Grace', 'Paul']);
    });
  });

  describe('students already there', () => {
    it('skips a student of the school with the same name and birth date, however it is written', async () => {
      const existing = await createStudent(tenant.subSchoolId);
      await db
        .update(students)
        .set({ firstName: 'Grâce', lastName: 'MUKENDI', dateOfBirth: born(12) })
        .where(eq(students.id, existing.id));

      const res = await send(secretary, {
        dryRun: false,
        ...list([
          ['Mukendi', '', 'Grace', 'F', written(12), ''],
          ['Mukendi', '', 'Grace', 'F', written(9), ''],
        ]),
      }).expect(200);

      expect(res.body.data.rows[0]).toMatchObject({ status: 'duplicate', duplicateOf: 'school' });
      expect(res.body.data.rows[1].status).toBe('ok');
      expect(await stored()).toHaveLength(2);
    });

    it('skips the second of two identical rows of the file, and keeps the first', async () => {
      const res = await send(secretary, {
        dryRun: false,
        ...list([
          ['Mukendi', '', 'Grace', 'F', written(12), ''],
          ['MUKENDI', '', 'grace', 'F', written(12), ''],
        ]),
      }).expect(200);

      expect(res.body.data.rows.map((r: { status: string }) => r.status)).toEqual([
        'ok',
        'duplicate',
      ]);
      expect(res.body.data.rows[1].duplicateOf).toBe('file');
      expect(await stored()).toHaveLength(1);
    });

    it('counts a student of another school for nothing: the same name there is another student', async () => {
      const foreign = await createTenant();
      const stranger = await createStudent(foreign.subSchoolId);
      await db
        .update(students)
        .set({ firstName: 'Grace', lastName: 'Mukendi', dateOfBirth: born(12) })
        .where(eq(students.id, stranger.id));

      const res = await send(secretary, {
        dryRun: false,
        ...list([['Mukendi', '', 'Grace', 'F', written(12), '']]),
      }).expect(200);

      expect(res.body.data.imported).toBe(1);
    });

    it('refuses an email a student of any school already has, and the same email twice in the file', async () => {
      const foreign = await createTenant();
      const stranger = await createStudent(foreign.subSchoolId, { email: 'Taken@Example.org' });
      const headers = ['Nom', 'Prénom', 'Sexe', 'Date de naissance', 'Email'];

      const res = await send(secretary, {
        dryRun: false,
        ...list(
          [
            ['Mukendi', 'Grace', 'F', written(12), 'taken@example.org'],
            ['Kabila', 'Marie', 'F', written(11), 'new@example.org'],
            ['Ngoy', 'Paul', 'M', written(10), 'NEW@example.org'],
          ],
          headers,
        ),
      }).expect(200);

      expect(res.body.data.rows.map((r: { status: string }) => r.status)).toEqual([
        'error',
        'ok',
        'error',
      ]);
      expect(res.body.data.rows[0].problems).toContainEqual({
        code: 'emailTaken',
        value: 'taken@example.org',
      });
      expect(stranger.email).toBe('Taken@Example.org');
      expect((await stored()).map((s) => s.firstName)).toEqual(['Marie']);
    });
  });

  describe('who may', () => {
    const one = list([['Mukendi', '', 'Grace', 'F', written(12), '']]);

    it('is open to the secretary, the admin and the director', async () => {
      for (const role of ['secretary', 'admin', 'director'] as const) {
        const token = await tokenFor(tenant, role);
        await send(token, { ...one, dryRun: true }).expect(200);
      }
    });

    it('is refused to a teacher, a parent and a student', async () => {
      for (const role of ['teacher', 'parent', 'student'] as const) {
        const token = await tokenFor(tenant, role);
        await send(token, { ...one, dryRun: false }).expect(403);
      }
      expect(await stored()).toEqual([]);
    });

    it("is refused for another school's campus, and for another school's class", async () => {
      const foreign = await createTenant();
      const foreignClass = await createClass(foreign.subSchoolId);

      await request(app)
        .post('/api/students/import')
        .set('Authorization', secretary)
        .send({ subSchoolId: foreign.subSchoolId, ...one, dryRun: false })
        .expect(403);
      await send(secretary, { ...one, dryRun: false, classId: foreignClass.id }).expect(404);

      expect(await stored()).toEqual([]);
      expect(
        await db.select().from(students).where(eq(students.subSchoolId, foreign.subSchoolId)),
      ).toEqual([]);
    });

    it('is refused without a token', async () => {
      await request(app)
        .post('/api/students/import')
        .send({ subSchoolId: tenant.subSchoolId, ...one })
        .expect(401);
    });
  });

  describe('what it accepts', () => {
    it('refuses more than a thousand rows, and a body with both or neither of table and csv', async () => {
      const many = Array.from({ length: 1001 }, () => [
        'Mukendi',
        '',
        'Grace',
        'F',
        written(12),
        '',
      ]);

      await send(secretary, list(many)).expect(400);
      await send(secretary, { csv: 'Nom;Prénom\nA;B', ...list([]) }).expect(400);
      await send(secretary, {}).expect(400);
      await send(secretary, { csv: 'Nom;Prénom'.concat('x'.repeat(1_600_000)) }).expect(400);
    });

    it('accepts a thousand rows', async () => {
      const rows = Array.from({ length: 1000 }, (_, i) => [
        `Nom${i}`,
        '',
        'Grace',
        'F',
        written(12),
        '',
      ]);

      const res = await send(secretary, { ...list(rows), dryRun: false }).expect(200);

      expect(res.body.data.imported).toBe(1000);
    });
  });

  describe('a student without an email', () => {
    it('can be added by hand too, and can have the address taken away', async () => {
      const director = await tokenFor(tenant, 'director');
      const created = await request(app)
        .post('/api/students')
        .set('Authorization', director)
        .send({
          subSchoolId: tenant.subSchoolId,
          firstName: 'Grace',
          lastName: 'Mukendi',
          gender: 'female',
          dateOfBirth: born(12),
          enrollmentDate: born(0, '01'),
        })
        .expect(201);
      expect(created.body.data.email).toBeNull();

      await request(app)
        .patch(`/api/students/${created.body.data.id}?subSchoolId=${tenant.subSchoolId}`)
        .set('Authorization', director)
        .send({ email: 'grace@example.org' })
        .expect(200);
      const cleared = await request(app)
        .patch(`/api/students/${created.body.data.id}?subSchoolId=${tenant.subSchoolId}`)
        .set('Authorization', director)
        .send({ email: null })
        .expect(200);

      expect(cleared.body.data.email).toBeNull();
    });

    it('does not stop two students from having none', async () => {
      await send(secretary, {
        dryRun: false,
        ...list([
          ['Mukendi', '', 'Grace', 'F', written(12), ''],
          ['Kabila', '', 'Marie', 'F', written(11), ''],
        ]),
      }).expect(200);

      expect((await stored()).map((s) => s.email)).toEqual([null, null]);
    });
  });
});
