import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { enrollments } from '@/db/schema';
import { schoolYearOf } from '@/shared/utils/school-year';
import { bearer } from '../setup/auth';
import {
  createClass,
  createStudent,
  createTenant,
  createUser,
  type Tenant,
} from '../setup/factories';

const app = createApp();

const NOW = schoolYearOf(new Date());
const PAST = '2020-2021';

describe('fees asked of new students or of those who come back', () => {
  let tenant: Tenant;
  let director: string;
  let klass: { id: string };
  let newcomer: { id: string };
  let returning: { id: string };

  const addFee = (body: object) =>
    request(app)
      .post(`/api/fees/classes/${klass.id}/items`)
      .set('Authorization', director)
      .send({ frequency: 'YEARLY', ...body });
  const account = async (studentId: string) =>
    (
      await request(app)
        .get(`/api/fees/students/${studentId}`)
        .set('Authorization', director)
        .expect(200)
    ).body.data;
  const summary = async () =>
    (
      await request(app)
        .get(`/api/fees/classes/${klass.id}`)
        .set('Authorization', director)
        .expect(200)
    ).body.data;

  beforeEach(async () => {
    tenant = await createTenant();
    const user = await createUser('director');
    director = bearer({
      id: user.id,
      role: 'director',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    klass = await createClass(tenant.subSchoolId);
    newcomer = await createStudent(tenant.subSchoolId);
    returning = await createStudent(tenant.subSchoolId);
    await db.insert(enrollments).values([
      { studentId: newcomer.id, classId: klass.id, schoolYear: NOW },
      { studentId: returning.id, classId: klass.id, schoolYear: PAST },
      { studentId: returning.id, classId: klass.id, schoolYear: NOW },
    ]);
    await addFee({ label: 'Scolarité', amount: 100 }).expect(201);
    await addFee({ label: 'Inscription', amount: 50, audience: 'NEW' }).expect(201);
    await addFee({ label: 'Réinscription', amount: 30, audience: 'RETURNING' }).expect(201);
  });

  it('asks the registration of a new student, and the re-registration of one who comes back', async () => {
    expect((await account(newcomer.id)).due).toBe(150);
    expect((await account(returning.id)).due).toBe(130);
  });

  it('shows a student only the lines that apply to them', async () => {
    const labels = (data: { lines: { label: string }[] }) => data.lines.map((l) => l.label).sort();

    expect(labels(await account(newcomer.id))).toEqual(['Inscription', 'Scolarité']);
    expect(labels(await account(returning.id))).toEqual(['Réinscription', 'Scolarité']);
  });

  it('adds up what each student of the class owes, and lists every line with its audience', async () => {
    const data = await summary();

    const dueOf = (id: string) =>
      data.students.find((s: { studentId: string }) => s.studentId === id).due;
    expect(dueOf(newcomer.id)).toBe(150);
    expect(dueOf(returning.id)).toBe(130);
    expect(
      data.items.map((i: { label: string; audience: string }) => [i.label, i.audience]),
    ).toEqual(
      expect.arrayContaining([
        ['Scolarité', 'ALL'],
        ['Inscription', 'NEW'],
        ['Réinscription', 'RETURNING'],
      ]),
    );
  });

  it('is asked of everyone unless a line says otherwise', async () => {
    const res = await addFee({ label: 'Cantine', amount: 10 }).expect(201);

    expect(res.body.data.audience).toBe('ALL');
    expect((await account(newcomer.id)).due).toBe(160);
    expect((await account(returning.id)).due).toBe(140);
  });

  it('can change whom a line is asked from', async () => {
    const { items } = await summary();
    const registration = items.find((i: { label: string }) => i.label === 'Inscription');

    expect((await account(returning.id)).due).toBe(130);
    await request(app)
      .patch(`/api/fees/items/${registration.id}`)
      .set('Authorization', director)
      .send({ audience: 'ALL' })
      .expect(200);

    expect((await account(returning.id)).due).toBe(180);
  });

  it('refuses an audience that does not exist', async () => {
    await addFee({ label: 'Autre', amount: 5, audience: 'EVERYBODY' }).expect(400);
  });

  it('counts the same in the statistics of the fees', async () => {
    const res = await request(app)
      .get(`/api/statistics/fees?year=${NOW}`)
      .set('Authorization', director)
      .expect(200);

    // 150 for the newcomer, 130 for the one coming back.
    expect(res.body.data.totals).toMatchObject({ students: 2, due: 280 });
  });
});
