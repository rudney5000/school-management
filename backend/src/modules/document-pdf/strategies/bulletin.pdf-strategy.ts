import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { grades, classes, academicPeriods, students, courses, subSchools } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { BulletinDocument } from '@school-hub/pdf-templates';
import type { DocumentPdfStrategy } from '@/modules/document-pdf/document-pdf.schema';
import type { BulletinSignDto } from '@/modules/signature/document-signature.schema';
import { mentionOf, percentOf, totalsOf, type CourseLine } from '@/modules/grading/grading';
import { chosenScaleOf } from '@/modules/grading/grading.service';

function gradesOf({ studentId, classId, academicPeriodId }: BulletinSignDto) {
  return db
    .select({
      courseId: grades.courseId,
      courseName: courses.name,
      score: grades.score,
      maxScore: grades.maxScore,
      coefficient: grades.coefficient,
    })
    .from(grades)
    .innerJoin(courses, eq(grades.courseId, courses.id))
    .where(
      and(
        eq(grades.studentId, studentId),
        eq(grades.classId, classId),
        eq(grades.academicPeriodId, academicPeriodId),
      ),
    );
}

/**
 * The result and mention of the school's scale, computed as on the report card
 * of the document engine; null for a school that chose no scale.
 */
export async function bulletinSummary(params: BulletinSignDto) {
  const scale = await chosenScaleOf(params.subSchoolId);
  if (!scale) return null;

  // One line per course: its grades added up, with its highest coefficient.
  const lines = new Map<string, CourseLine & { score: number }>();
  for (const grade of await gradesOf(params)) {
    const line = lines.get(grade.courseId) ?? { score: 0, max: 0, coefficient: 0 };
    line.score += Number(grade.score ?? 0);
    line.max += Number(grade.maxScore);
    line.coefficient = Math.max(line.coefficient, Number(grade.coefficient));
    lines.set(grade.courseId, line);
  }
  const courseLines = [...lines.values()];
  if (courseLines.length === 0) return null;

  const { obtained, max, percent } = totalsOf(courseLines, scale);
  const points = scale.display === 'percent' && !scale.weighted;
  const result = points
    ? `${obtained} / ${max} (${percent} %)`
    : scale.display === 'percent'
      ? `${percent} %`
      : `${obtained} / ${max}`;

  return { result, mention: mentionOf(percentOf(courseLines, scale.weighted), scale) };
}

export const bulletinPdfStrategy: DocumentPdfStrategy<'bulletin'> = {
  async buildDocument(params, locale, signature) {
    const { subSchoolId, classId, studentId, academicPeriodId } = params;
    const [subSchool] = await db.select().from(subSchools).where(eq(subSchools.id, subSchoolId));
    const [classRow] = await db.select().from(classes).where(eq(classes.id, classId));
    const [periodRow] = await db
      .select()
      .from(academicPeriods)
      .where(eq(academicPeriods.id, academicPeriodId));
    const [student] = await db.select().from(students).where(eq(students.id, studentId));

    if (!subSchool) {
      throw new AppError('NOT_FOUND', 'École introuvable', 404);
    }
    if (!student) {
      throw new AppError('NOT_FOUND', 'Élève introuvable', 404);
    }

    const studentGrades = await gradesOf(params);

    return BulletinDocument({
      locale,
      schoolName: subSchool.name,
      studentFullName: `${student.firstName} ${student.lastName}`,
      className: classRow?.name ?? '—',
      academicPeriodLabel: periodRow?.name ?? '—',
      rows: studentGrades.map((g) => ({
        course: g.courseName,
        score: g.score ?? '-',
        maxScore: g.maxScore,
        coefficient: g.coefficient,
      })),
      summary: await bulletinSummary(params),
      provisional: signature.provisional === true,
      signature: signature.provisional ? null : signature,
    });
  },
};
