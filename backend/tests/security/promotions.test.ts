import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { createApp } from '@/app';
import { db } from '@/db';
import {
  cities,
  classes,
  countries,
  departments,
  districts,
  enrollments,
  schools,
  subSchools,
} from '@/db/schema';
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
  const user = await createUser(role, {});
  return bearer({
    id: user.id,
    role,
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
}

describe('year-end promotion', () => {
  let tenant: Tenant;
  let director: string;
  let sixth: { id: string };
  let seventh: { id: string };

  const enroll = async (subSchoolId: string, classId: string, schoolYear = '2025-2026') => {
    const student = await createStudent(subSchoolId);
    await db.insert(enrollments).values({ studentId: student.id, classId, schoolYear });
    return student;
  };

  const promote = (token: string, body: object) =>
    request(app).post('/api/promotions').set('Authorization', token).send(body);
  const roster = (token: string, classId: string, year = '2025-2026') =>
    request(app).get(`/api/promotions?classId=${classId}&year=${year}`).set('Authorization', token);
  const outcomeOf = async (studentId: string, classId: string, year = '2025-2026') => {
    const [row] = await db
      .select({ outcome: enrollments.outcome })
      .from(enrollments)
      .where(
        and(
          eq(enrollments.studentId, studentId),
          eq(enrollments.classId, classId),
          eq(enrollments.schoolYear, year),
        ),
      );
    return row?.outcome;
  };
  const placesOf = (studentId: string) =>
    db
      .select({ classId: enrollments.classId, schoolYear: enrollments.schoolYear })
      .from(enrollments)
      .where(eq(enrollments.studentId, studentId));

  beforeEach(async () => {
    tenant = await createTenant();
    director = await tokenFor(tenant, 'director');
    sixth = await createClass(tenant.subSchoolId);
    seventh = await createClass(tenant.subSchoolId);
  });

  it('lists the students of a class for the year that ends', async () => {
    const mine = await enroll(tenant.subSchoolId, sixth.id);
    await enroll(tenant.subSchoolId, sixth.id, '2024-2025');

    const { data } = (await roster(director, sixth.id).expect(200)).body;

    expect(data.schoolYear).toBe('2025-2026');
    expect(data.nextSchoolYear).toBe('2026-2027');
    expect(data.students.map((s: { studentId: string }) => s.studentId)).toEqual([mine.id]);
    expect(data.students[0].next).toBeNull();
  });

  it('enrolls the ones who move on in the class they go to, for the next year', async () => {
    const passes = await enroll(tenant.subSchoolId, sixth.id);
    const repeats = await enroll(tenant.subSchoolId, sixth.id);
    const leaves = await enroll(tenant.subSchoolId, sixth.id);

    const res = await promote(director, {
      year: '2025-2026',
      fromClassId: sixth.id,
      moves: [
        { studentId: passes.id, toClassId: seventh.id },
        { studentId: repeats.id, toClassId: sixth.id },
      ],
    }).expect(201);

    expect(res.body.data).toEqual({
      schoolYear: '2026-2027',
      created: 2,
      departed: 0,
      skipped: [],
    });
    expect(await placesOf(passes.id)).toContainEqual({
      classId: seventh.id,
      schoolYear: '2026-2027',
    });
    expect(await placesOf(repeats.id)).toContainEqual({
      classId: sixth.id,
      schoolYear: '2026-2027',
    });
    // The student who leaves keeps their history and gets no place.
    expect(await placesOf(leaves.id)).toEqual([{ classId: sixth.id, schoolYear: '2025-2026' }]);
  });

  it('enrolls them as complete: the director has chosen the place, nothing is left to do', async () => {
    const student = await enroll(tenant.subSchoolId, sixth.id);

    await promote(director, {
      year: '2025-2026',
      fromClassId: sixth.id,
      moves: [{ studentId: student.id, toClassId: seventh.id }],
    }).expect(201);

    const [next] = await db
      .select({ status: enrollments.status })
      .from(enrollments)
      .where(and(eq(enrollments.studentId, student.id), eq(enrollments.schoolYear, '2026-2027')));
    expect(next?.status).toBe('complete');
  });

  it('shows where a student already goes next, and does not place them twice', async () => {
    const student = await enroll(tenant.subSchoolId, sixth.id);
    const body = {
      year: '2025-2026',
      fromClassId: sixth.id,
      moves: [{ studentId: student.id, toClassId: seventh.id }],
    };
    await promote(director, body).expect(201);

    const again = await promote(director, body).expect(201);

    expect(again.body.data).toEqual({
      schoolYear: '2026-2027',
      created: 0,
      departed: 0,
      skipped: [student.id],
    });
    const { data } = (await roster(director, sixth.id).expect(200)).body;
    expect(data.students[0].next).toMatchObject({ classId: seventh.id });
    const next = await db
      .select()
      .from(enrollments)
      .where(and(eq(enrollments.studentId, student.id), eq(enrollments.schoolYear, '2026-2027')));
    expect(next).toHaveLength(1);
  });

  it('refuses a student who was not in that class that year, and places nobody', async () => {
    const inClass = await enroll(tenant.subSchoolId, sixth.id);
    const stranger = await enroll(tenant.subSchoolId, seventh.id);

    await promote(director, {
      year: '2025-2026',
      fromClassId: sixth.id,
      moves: [
        { studentId: inClass.id, toClassId: seventh.id },
        { studentId: stranger.id, toClassId: seventh.id },
      ],
    }).expect(422);

    expect(await placesOf(inClass.id)).toHaveLength(1);
  });

  it('never touches another school', async () => {
    const other = await createTenant();
    const theirClass = await createClass(other.subSchoolId);
    const theirStudent = await enroll(other.subSchoolId, theirClass.id);
    const mine = await enroll(tenant.subSchoolId, sixth.id);

    await roster(director, theirClass.id).expect(404);
    await promote(director, {
      year: '2025-2026',
      fromClassId: theirClass.id,
      moves: [{ studentId: theirStudent.id, toClassId: theirClass.id }],
    }).expect(404);
    await promote(director, {
      year: '2025-2026',
      fromClassId: sixth.id,
      moves: [{ studentId: mine.id, toClassId: theirClass.id }],
    }).expect(404);

    expect(await placesOf(mine.id)).toHaveLength(1);
    expect(await placesOf(theirStudent.id)).toHaveLength(1);
  });

  it('refuses a malformed year or an empty list', async () => {
    await roster(director, sixth.id, '2026').expect(400);
    await promote(director, { year: '2025-2027', fromClassId: sixth.id, moves: [] }).expect(400);
    await promote(director, { year: '2025-2026', fromClassId: sixth.id, moves: [] }).expect(400);
  });

  it('is for the administration only', async () => {
    for (const role of ['secretary', 'teacher', 'parent', 'student'] as const) {
      const token = await tokenFor(tenant, role);
      await roster(token, sixth.id).expect(403);
      await promote(token, { year: '2025-2026', fromClassId: sixth.id, moves: [] }).expect(403);
    }
    await request(app).get('/api/promotions').expect(401);
  });

  describe('what became of each student', () => {
    it('records on the ending year that a student moved up or repeated', async () => {
      const passes = await enroll(tenant.subSchoolId, sixth.id);
      const repeats = await enroll(tenant.subSchoolId, sixth.id);

      await promote(director, {
        year: '2025-2026',
        fromClassId: sixth.id,
        moves: [
          { studentId: passes.id, toClassId: seventh.id },
          { studentId: repeats.id, toClassId: sixth.id },
        ],
      }).expect(201);

      expect(await outcomeOf(passes.id, sixth.id)).toBe('promoted');
      expect(await outcomeOf(repeats.id, sixth.id)).toBe('repeated');
    });

    it('records the ones who graduate or leave, and enrolls them nowhere', async () => {
      const graduate = await enroll(tenant.subSchoolId, sixth.id);
      const leaver = await enroll(tenant.subSchoolId, sixth.id);

      const res = await promote(director, {
        year: '2025-2026',
        fromClassId: sixth.id,
        departures: [
          { studentId: graduate.id, outcome: 'graduated' },
          { studentId: leaver.id, outcome: 'left' },
        ],
      }).expect(201);

      expect(res.body.data).toMatchObject({ created: 0, departed: 2 });
      expect(await outcomeOf(graduate.id, sixth.id)).toBe('graduated');
      expect(await outcomeOf(leaver.id, sixth.id)).toBe('left');
      expect(await placesOf(graduate.id)).toHaveLength(1);
      expect(await placesOf(leaver.id)).toHaveLength(1);
    });

    it('takes moves and departures of the same class in one request', async () => {
      const passes = await enroll(tenant.subSchoolId, sixth.id);
      const leaver = await enroll(tenant.subSchoolId, sixth.id);

      const res = await promote(director, {
        year: '2025-2026',
        fromClassId: sixth.id,
        moves: [{ studentId: passes.id, toClassId: seventh.id }],
        departures: [{ studentId: leaver.id, outcome: 'left' }],
      }).expect(201);

      expect(res.body.data).toMatchObject({ created: 1, departed: 1 });
    });

    it('records nothing when one student was not in the class that year', async () => {
      const inClass = await enroll(tenant.subSchoolId, sixth.id);
      const stranger = await enroll(tenant.subSchoolId, seventh.id);

      await promote(director, {
        year: '2025-2026',
        fromClassId: sixth.id,
        departures: [
          { studentId: inClass.id, outcome: 'left' },
          { studentId: stranger.id, outcome: 'left' },
        ],
      }).expect(422);

      expect(await outcomeOf(inClass.id, sixth.id)).toBeNull();
    });

    it('refuses a student who is both moved and gone', async () => {
      const student = await enroll(tenant.subSchoolId, sixth.id);

      await promote(director, {
        year: '2025-2026',
        fromClassId: sixth.id,
        moves: [{ studentId: student.id, toClassId: seventh.id }],
        departures: [{ studentId: student.id, outcome: 'left' }],
      }).expect(400);
    });

    it('leaves alone a student who already has a place for the next year', async () => {
      const student = await enroll(tenant.subSchoolId, sixth.id);
      await db
        .insert(enrollments)
        .values({ studentId: student.id, classId: seventh.id, schoolYear: '2026-2027' });

      const res = await promote(director, {
        year: '2025-2026',
        fromClassId: sixth.id,
        departures: [{ studentId: student.id, outcome: 'left' }],
      }).expect(201);

      expect(res.body.data).toMatchObject({ departed: 0, skipped: [student.id] });
      expect(await outcomeOf(student.id, sixth.id)).toBeNull();
    });

    it('shows in the list what was already decided', async () => {
      const gone = await enroll(tenant.subSchoolId, sixth.id);
      await promote(director, {
        year: '2025-2026',
        fromClassId: sixth.id,
        departures: [{ studentId: gone.id, outcome: 'graduated' }],
      }).expect(201);

      const { data } = (await roster(director, sixth.id).expect(200)).body;

      expect(data.students[0]).toMatchObject({ studentId: gone.id, outcome: 'graduated' });
    });
  });

  describe('the class proposed for the next year', () => {
    /** Puts the school of the tenant in a country the ladders know, whatever the test data is. */
    const inCountry = async (subSchoolId: string, code: string) => {
      const [existing] = await db.select().from(countries).where(eq(countries.code, code));
      const [country] = existing
        ? [existing]
        : await db
            .insert(countries)
            .values({ name: `Country ${code}`, code })
            .returning();
      const [row] = await db
        .select({ departmentId: cities.departmentId })
        .from(subSchools)
        .innerJoin(schools, eq(schools.id, subSchools.schoolId))
        .innerJoin(districts, eq(districts.id, schools.districtId))
        .innerJoin(cities, eq(cities.id, districts.cityId))
        .where(eq(subSchools.id, subSchoolId));
      await db
        .update(departments)
        .set({ countryId: country!.id })
        .where(eq(departments.id, row!.departmentId));
    };
    const level = (id: string, gradeLevel: string, name?: string) =>
      db
        .update(classes)
        .set({ gradeLevel, ...(name ? { name } : {}) })
        .where(eq(classes.id, id));

    it('is the class of the next level in the school system of the country', async () => {
      await inCountry(tenant.subSchoolId, 'COG');
      await level(sixth.id, 'CM1', 'CM1');
      await level(seventh.id, 'CM2', 'CM2');
      await enroll(tenant.subSchoolId, sixth.id);

      const { data } = (await roster(director, sixth.id).expect(200)).body;

      expect(data.suggestedClass).toEqual({ id: seventh.id, name: 'CM2' });
    });

    it('follows the system of the country: the same levels mean nothing in another one', async () => {
      await inCountry(tenant.subSchoolId, 'CIV');
      await level(sixth.id, 'CM1', 'CM1');
      await level(seventh.id, 'CM2', 'CM2');
      await enroll(tenant.subSchoolId, sixth.id);

      const { data } = (await roster(director, sixth.id).expect(200)).body;

      expect(data.suggestedClass).toBeNull();
    });

    it('goes to the class of the same series when the next level has several', async () => {
      await inCountry(tenant.subSchoolId, 'COG');
      // The names say nothing of the series: it is the series that tells them apart.
      await db
        .update(classes)
        .set({ gradeLevel: '1ère', series: 'C', name: '1ère Maths' })
        .where(eq(classes.id, sixth.id));
      await db
        .update(classes)
        .set({ gradeLevel: 'Terminale', series: 'D', name: 'Terminale Sciences' })
        .where(eq(classes.id, seventh.id));
      const sameSeries = await createClass(tenant.subSchoolId);
      await db
        .update(classes)
        .set({ gradeLevel: 'Terminale', series: 'C', name: 'Terminale Maths' })
        .where(eq(classes.id, sameSeries.id));
      await enroll(tenant.subSchoolId, sixth.id);

      const { data } = (await roster(director, sixth.id).expect(200)).body;

      expect(data.suggestedClass).toEqual({ id: sameSeries.id, name: 'Terminale Maths' });
    });

    it('proposes nothing for the last level', async () => {
      await inCountry(tenant.subSchoolId, 'COG');
      await level(sixth.id, 'Terminale', 'Terminale');
      await level(seventh.id, 'CM2', 'CM2');
      await enroll(tenant.subSchoolId, sixth.id);

      const { data } = (await roster(director, sixth.id).expect(200)).body;

      expect(data.suggestedClass).toBeNull();
      expect(data.lastLevel).toBe(true);
    });

    it('is not the last level when the class is simply not in the ladder', async () => {
      await inCountry(tenant.subSchoolId, 'COG');
      await level(sixth.id, 'Maternelle', 'Maternelle');
      await enroll(tenant.subSchoolId, sixth.id);

      const { data } = (await roster(director, sixth.id).expect(200)).body;

      expect(data.lastLevel).toBe(false);
    });
  });
});
