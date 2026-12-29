import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import { students, subSchools } from '@/db/schema';
import { bearer } from '../setup/auth';
import { createStudent, createTenant, createUser, type Tenant } from '../setup/factories';

const app = createApp();

type Role = 'admin' | 'secretary' | 'teacher';

async function tokenFor(tenant: Tenant, role: Role) {
  const user = await createUser(role);
  return bearer({ id: user.id, role, schoolId: tenant.schoolId, subSchoolId: tenant.subSchoolId });
}

const newStudent = (tenant: Tenant, extra: object = {}) => ({
  subSchoolId: tenant.subSchoolId,
  firstName: 'Grace',
  lastName: 'Mukendi',
  gender: 'female',
  dateOfBirth: '2012-03-12',
  enrollmentDate: '2025-09-01',
  ...extra,
});

describe("a student's matricule", () => {
  let tenant: Tenant;
  let secretary: string;
  let prefix: string;

  const create = (body: object, token = secretary) =>
    request(app).post('/api/students').set('Authorization', token).send(body);

  beforeEach(async () => {
    tenant = await createTenant();
    secretary = await tokenFor(tenant, 'secretary');
    const [campus] = await db
      .select({ code: subSchools.code })
      .from(subSchools)
      .where(eq(subSchools.id, tenant.subSchoolId));
    prefix = campus.code.toUpperCase().replace(/[^A-Z0-9]+/g, '');
  });

  it('is given when a student is created: the campus, the year, a number counting up', async () => {
    const first = await create(newStudent(tenant));
    const second = await create(newStudent(tenant, { firstName: 'Marie' }));

    expect(first.status).toBe(201);
    expect(first.body.data.matricule).toBe(`${prefix}-2025-0001`);
    expect(second.body.data.matricule).toBe(`${prefix}-2025-0002`);
  });

  it('counts per year of enrollment', async () => {
    await create(newStudent(tenant));
    const next = await create(newStudent(tenant, { enrollmentDate: '2026-01-10' }));

    expect(next.body.data.matricule).toBe(`${prefix}-2026-0001`);
  });

  it('keeps the one the school gives, and refuses it twice in a campus', async () => {
    const own = await create(newStudent(tenant, { matricule: 'A-77' }));
    const again = await create(newStudent(tenant, { firstName: 'Marie', matricule: 'A-77' }));

    expect(own.body.data.matricule).toBe('A-77');
    expect(again.status).toBe(409);
  });

  it('may be the same in two campuses', async () => {
    const other = await createTenant();
    const otherToken = await tokenFor(other, 'secretary');
    await create(newStudent(tenant, { matricule: 'A-77' }));
    const res = await create(newStudent(other, { matricule: 'A-77' }), otherToken);

    expect(res.status).toBe(201);
  });

  it('is edited by hand, and taken away with null', async () => {
    const made = await create(newStudent(tenant));
    const id = made.body.data.id as string;
    const patch = (body: object) =>
      request(app)
        .patch(`/api/students/${id}`)
        .query({ subSchoolId: tenant.subSchoolId })
        .set('Authorization', secretary)
        .send(body);

    const changed = await patch({ matricule: 'SJ-0042' });
    expect(changed.body.data.matricule).toBe('SJ-0042');

    const cleared = await patch({ matricule: null });
    expect(cleared.body.data.matricule).toBeNull();
  });

  it('refuses a matricule another student of the campus already has', async () => {
    await create(newStudent(tenant, { matricule: 'A-1' }));
    const made = await create(newStudent(tenant, { firstName: 'Marie' }));
    const res = await request(app)
      .patch(`/api/students/${made.body.data.id}`)
      .query({ subSchoolId: tenant.subSchoolId })
      .set('Authorization', secretary)
      .send({ matricule: 'A-1' });

    expect(res.status).toBe(409);
  });

  describe('for the students that have none', () => {
    it('are given one, the oldest enrollment first, and the others are left alone', async () => {
      const old = await createStudent(tenant.subSchoolId);
      const recent = await createStudent(tenant.subSchoolId);
      await db
        .update(students)
        .set({ enrollmentDate: '2025-09-01' })
        .where(eq(students.id, recent.id));
      const kept = await create(newStudent(tenant, { matricule: 'KEEP-1' }));

      const res = await request(app)
        .post('/api/students/matricules')
        .set('Authorization', secretary)
        .send({ subSchoolId: tenant.subSchoolId });

      expect(res.status).toBe(200);
      expect(res.body.data.assigned).toBe(2);
      const [oldRow] = await db.select().from(students).where(eq(students.id, old.id));
      const [recentRow] = await db.select().from(students).where(eq(students.id, recent.id));
      const [keptRow] = await db.select().from(students).where(eq(students.id, kept.body.data.id));
      expect(oldRow.matricule).toBe(`${prefix}-2024-0001`);
      expect(recentRow.matricule).toBe(`${prefix}-2025-0001`);
      expect(keptRow.matricule).toBe('KEEP-1');
    });

    it('is closed to a teacher', async () => {
      const teacher = await tokenFor(tenant, 'teacher');
      const res = await request(app)
        .post('/api/students/matricules')
        .set('Authorization', teacher)
        .send({ subSchoolId: tenant.subSchoolId });

      expect(res.status).toBe(403);
    });
  });

  describe('in a school list', () => {
    const headers = ['Nom', 'Prénom', 'Sexe', 'Date de naissance', 'Matricule'];
    const send = (rows: string[][], dryRun = false) =>
      request(app)
        .post('/api/students/import')
        .set('Authorization', secretary)
        .send({ subSchoolId: tenant.subSchoolId, dryRun, table: { headers, rows } });

    it('is read from its column, and given to the rows that have none', async () => {
      const res = await send([
        ['Mukendi', 'Grace', 'F', '12/03/2012', 'MK-1'],
        ['Kabila', 'Marie', 'F', '10/03/2012', ''],
      ]);

      expect(res.body.data.imported).toBe(2);
      const rows = await db
        .select()
        .from(students)
        .where(eq(students.subSchoolId, tenant.subSchoolId));
      const byName = Object.fromEntries(rows.map((r) => [r.firstName, r.matricule]));
      expect(byName.Grace).toBe('MK-1');
      expect(byName.Marie).toMatch(new RegExp(`^${prefix}-\\d{4}-0001$`));
    });

    it('is reported when a row takes one that is already given', async () => {
      await create(newStudent(tenant, { firstName: 'Paul', matricule: 'MK-1' }));
      const res = await send(
        [
          ['Mukendi', 'Grace', 'F', '12/03/2012', 'MK-1'],
          ['Kabila', 'Marie', 'F', '10/03/2012', 'mk-1'],
        ],
        true,
      );

      const problems = res.body.data.rows.map((r: { problems: Array<{ code: string }> }) =>
        r.problems.map((p) => p.code),
      );
      expect(problems).toEqual([['matriculeTaken'], ['matriculeTaken']]);
    });

    it('reads the nationality, the regime and the State placement, and flags what it cannot read', async () => {
      const civil = [
        'Nom',
        'Prénom',
        'Sexe',
        'Date de naissance',
        'Nationalité',
        'Régime',
        'Affecté(e)',
      ];
      const rows = [
        ['Mukendi', 'Grace', 'F', '12/03/2012', 'Congolaise', 'Demi-pensionnaire', 'Non'],
        ['Kabila', 'Marie', 'F', '10/03/2012', 'Angolaise', 'Interne', 'Oui'],
        ['Ilunga', 'Paul', 'M', '09/03/2012', '', 'Externe', ''],
        ['Banza', 'Eve', 'F', '08/03/2012', '', 'Pensionnat', 'Peut-être'],
      ];
      const res = await request(app)
        .post('/api/students/import')
        .set('Authorization', secretary)
        .send({ subSchoolId: tenant.subSchoolId, dryRun: false, table: { headers: civil, rows } });

      expect(res.body.data.imported).toBe(3);
      const problems = res.body.data.rows[3].problems.map((p: { code: string }) => p.code);
      expect(problems).toEqual(['invalidRegime', 'invalidYesNo']);

      const stored = await db
        .select()
        .from(students)
        .where(eq(students.subSchoolId, tenant.subSchoolId));
      const byName = Object.fromEntries(stored.map((r) => [r.firstName, r]));
      expect(byName.Grace).toMatchObject({
        nationality: 'Congolaise',
        regime: 'half_boarding',
        stateAssigned: false,
      });
      expect(byName.Marie).toMatchObject({ regime: 'boarding', stateAssigned: true });
      expect(byName.Paul).toMatchObject({ nationality: null, regime: 'day', stateAssigned: null });
    });
  });
});
