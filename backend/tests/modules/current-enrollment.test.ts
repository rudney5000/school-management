import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { enrollments } from '@/db/schema';
import { currentClassByStudent, currentClassIdsOf } from '@/modules/classes/class-links';
import { readableClassIds } from '@/shared/utils/resolvers/readable-students';
import { nextSchoolYear } from '@/modules/promotions/promotions.service';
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
const NEXT = nextSchoolYear(NOW);
const PAST = '2020-2021';

describe('the enrollment that counts for a student', () => {
  let tenant: Tenant;
  let director: string;
  let past: { id: string };
  let current: { id: string };
  let next: { id: string };

  const enroll = (studentId: string, classId: string, schoolYear: string, archived = false) =>
    db.insert(enrollments).values({
      studentId,
      classId,
      schoolYear,
      ...(archived ? { archivedAt: new Date() } : {}),
    });
  const addFee = (classId: string, amount: number) =>
    request(app)
      .post(`/api/fees/classes/${classId}/items`)
      .set('Authorization', director)
      .send({ label: 'Scolarité', frequency: 'YEARLY', amount })
      .expect(201);
  const owed = async (studentId: string) =>
    (
      await request(app)
        .get(`/api/fees/students/${studentId}`)
        .set('Authorization', director)
        .expect(200)
    ).body.data.due;
  const counts = async () => {
    const res = await request(app)
      .get(`/api/classes?subSchoolId=${tenant.subSchoolId}`)
      .set('Authorization', director)
      .expect(200);
    const rows: { id: string; studentsCount: number }[] = res.body.data.items ?? res.body.data;
    return new Map(rows.map((row) => [row.id, row.studentsCount]));
  };

  beforeEach(async () => {
    tenant = await createTenant();
    const user = await createUser('director');
    director = bearer({
      id: user.id,
      role: 'director',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    past = await createClass(tenant.subSchoolId);
    current = await createClass(tenant.subSchoolId);
    next = await createClass(tenant.subSchoolId);
  });

  it('owes the fees of the class of this year, not of the years before or after', async () => {
    await addFee(past.id, 100);
    await addFee(current.id, 200);
    await addFee(next.id, 400);
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, past.id, PAST);
    await enroll(student.id, current.id, NOW);
    await enroll(student.id, next.id, NEXT);

    expect(await owed(student.id)).toBe(200);
  });

  it('still owes the fees of the last class when the student was not enrolled again yet', async () => {
    await addFee(past.id, 100);
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, past.id, PAST);

    expect(await owed(student.id)).toBe(100);
  });

  it('counts a student in the class of this year only', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, past.id, PAST);
    await enroll(student.id, current.id, NOW);
    await enroll(student.id, next.id, NEXT);

    const byClass = await counts();

    expect(byClass.get(past.id)).toBe(0);
    expect(byClass.get(current.id)).toBe(1);
    expect(byClass.get(next.id)).toBe(0);
  });

  it('keeps counting a student in the last class until they are enrolled again', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, past.id, PAST);

    expect((await counts()).get(past.id)).toBe(1);
  });

  it('ignores an archived enrollment, and falls back on the one before', async () => {
    await addFee(past.id, 100);
    await addFee(current.id, 200);
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, past.id, PAST);
    await enroll(student.id, current.id, NOW, true);

    expect(await owed(student.id)).toBe(100);
  });

  it('gives the class of this year as the current class of a student', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, past.id, PAST);
    await enroll(student.id, current.id, NOW);
    await enroll(student.id, next.id, NEXT);

    const classes = await currentClassByStudent([student.id]);

    expect(classes.get(student.id)?.id).toBe(current.id);
  });

  it('lists the classes of this year for the family, the timetable, the exams and the programmes', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, past.id, PAST);
    await enroll(student.id, current.id, NOW);
    await enroll(student.id, next.id, NEXT);

    expect(await currentClassIdsOf([student.id])).toEqual([current.id]);

    const account = await createUser('student', { studentId: student.id });
    expect(await readableClassIds({ id: account.id, role: 'student' })).toEqual([current.id]);
  });

  it('lists the last class of a student not enrolled again yet, and nothing for nobody', async () => {
    const student = await createStudent(tenant.subSchoolId);
    await enroll(student.id, past.id, PAST);

    expect(await currentClassIdsOf([student.id])).toEqual([past.id]);
    expect(await currentClassIdsOf([])).toEqual([]);
  });
});
