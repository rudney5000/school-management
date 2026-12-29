import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { classes, enrollments, students } from '@/db/schema';
import { BulletinCollector, schoolYearOf } from '@/modules/documents/collectors/bulletin.collector';
import {
  createAcademicPeriod,
  createClass,
  createEnrollment,
  createStudent,
  createTenant,
} from '../setup/factories';

describe('what a Congolese bulletin says about the student', () => {
  it('carries the nationality, the regime, the State placement, the series and the repeating', async () => {
    const { subSchoolId } = await createTenant();
    const klass = await createClass(subSchoolId);
    const period = await createAcademicPeriod(subSchoolId);
    await db.update(classes).set({ series: 'Littéraire' }).where(eq(classes.id, klass.id));
    const student = await createStudent(subSchoolId);
    await db
      .update(students)
      .set({ nationality: 'Congolaise', regime: 'half_boarding', stateAssigned: false })
      .where(eq(students.id, student.id));
    await createEnrollment(student.id, klass.id);

    const collect = () =>
      new BulletinCollector().collect(
        { studentId: student.id, classId: klass.id, academicPeriodId: period.id },
        { subSchoolId, preview: true },
      );

    const first = await collect();
    expect(first.student).toMatchObject({
      nationality: 'Congolaise',
      regime: 'Demi-pensionnaire',
      assigned: 'Non',
      repeater: 'Non',
    });
    expect(first.class.series).toBe('Littéraire');

    // Left unknown: nothing is printed for it.
    await db
      .update(students)
      .set({ regime: null, stateAssigned: null })
      .where(eq(students.id, student.id));
    expect((await collect()).student).toMatchObject({ regime: null, assigned: null });

    // The year before ended with a repeat: the student repeats this one.
    const [year] = schoolYearOf(new Date(period.startDate)).split('-').map(Number);
    await db.insert(enrollments).values({
      studentId: student.id,
      classId: klass.id,
      schoolYear: `${year - 1}-${year}`,
      outcome: 'repeated',
    });
    expect((await collect()).student.repeater).toBe('Oui');
  });
});
