import { readFileSync } from 'fs';
import path from 'path';
import { asc, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { grades } from '@/db/schema';
import { GradesService } from '@/modules/grades/grades.service';
import {
  createAcademicPeriod,
  createAdminIn,
  createClass,
  createCourse,
  createStudent,
  createTenant,
} from '../setup/factories';

const service = new GradesService();

async function campus() {
  const tenant = await createTenant();
  const { user } = await createAdminIn(tenant.subSchoolId);
  const student = await createStudent(tenant.subSchoolId);
  const klass = await createClass(tenant.subSchoolId);
  const course = await createCourse(tenant.subSchoolId);
  const period = await createAcademicPeriod(tenant.subSchoolId);
  return { subSchoolId: tenant.subSchoolId, user, student, klass, course, period };
}

describe('one grade per student, course, period and kind', () => {
  let c: Awaited<ReturnType<typeof campus>>;

  beforeEach(async () => {
    c = await campus();
  });

  const enterClassGrades = (score: number) =>
    service.bulkCreate(
      {
        courseId: c.course.id,
        classId: c.klass.id,
        academicPeriodId: c.period.id,
        gradeType: 'homework',
        maxScore: 20,
        coefficient: 1,
        results: [{ studentId: c.student.id, score }],
      },
      c.subSchoolId,
      c.user.id,
      null,
    );

  it("corrects the grade when a class's grades are entered again, without an exam", async () => {
    await enterClassGrades(12);
    await enterClassGrades(15);

    const stored = await db.select().from(grades);
    expect(stored).toHaveLength(1);
    expect(stored[0].score).toBe('15.00');
  });

  it('lets the migration keep only the latest of grades entered twice before the fix', async () => {
    // The data as it was before: the old index, and a duplicate it let in.
    await db.execute(sql`ALTER TABLE grades DROP CONSTRAINT unique_grade_idx`);
    const base = {
      subSchoolId: c.subSchoolId,
      studentId: c.student.id,
      courseId: c.course.id,
      classId: c.klass.id,
      academicPeriodId: c.period.id,
      gradeType: 'homework' as const,
    };
    await db.insert(grades).values([
      { ...base, score: '11', updatedAt: new Date('2026-10-01') },
      { ...base, score: '14', updatedAt: new Date('2026-10-05') },
      { ...base, gradeType: 'oral' as const, score: '9' },
    ]);

    // The clean-up step of migration 0025, as it runs on the cloud's data.
    const migration = readFileSync(
      path.resolve('src/db/migrations/0025_grades_unique_nulls_not_distinct.sql'),
      'utf8',
    );
    const cleanUp = migration
      .split('--> statement-breakpoint')
      .find((statement) => statement.includes('DELETE FROM'))!;
    await db.execute(sql.raw(cleanUp));
    await db.execute(
      sql`ALTER TABLE grades ADD CONSTRAINT unique_grade_idx UNIQUE NULLS NOT DISTINCT
          (student_id, course_id, academic_period_id, exam_id, grade_type)`,
    );

    const kept = await db.select().from(grades).orderBy(asc(grades.gradeType));
    expect(kept.map((g) => [g.gradeType, g.score])).toEqual([
      ['homework', '14.00'],
      ['oral', '9.00'],
    ]);
  });
});
