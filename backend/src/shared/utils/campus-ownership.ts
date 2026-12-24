import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { academicPeriods, classes, courses, students, teacherSchools, teachers } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';

type References = {
  studentIds?: (string | null | undefined)[];
  classId?: string | null;
  courseId?: string | null;
  academicPeriodId?: string | null;
  teacherId?: string | null;
};

const notFound = (what: string) => new AppError('NOT_FOUND', `${what} introuvable`, 404);

const present = (ids: (string | null | undefined)[] = []) => [
  ...new Set(ids.filter((id): id is string => !!id)),
];

/**
 * Checks that what a request points at by its id belongs to the campus it works in. An id from
 * another campus or another school reads as not found, as if it did not exist: the body is the
 * client's word, and an id it holds is not thereby its own.
 */
export async function assertInCampus(subSchoolId: string, refs: References): Promise<void> {
  const studentIds = present(refs.studentIds);
  if (studentIds.length > 0) {
    const found = await db
      .select({ id: students.id })
      .from(students)
      .where(and(inArray(students.id, studentIds), eq(students.subSchoolId, subSchoolId)));
    if (found.length !== studentIds.length) throw notFound('Élève');
  }

  const one = async (
    what: string,
    id: string | null | undefined,
    lookup: (id: string) => Promise<unknown[]>,
  ) => {
    if (!id) return;
    if ((await lookup(id)).length === 0) throw notFound(what);
  };

  await one('Classe', refs.classId, (id) =>
    db
      .select({ id: classes.id })
      .from(classes)
      .where(and(eq(classes.id, id), eq(classes.subSchoolId, subSchoolId))),
  );
  await one('Matière', refs.courseId, (id) =>
    db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.id, id), eq(courses.subSchoolId, subSchoolId))),
  );
  await one('Période', refs.academicPeriodId, (id) =>
    db
      .select({ id: academicPeriods.id })
      .from(academicPeriods)
      .where(and(eq(academicPeriods.id, id), eq(academicPeriods.subSchoolId, subSchoolId))),
  );
  await one('Enseignant', refs.teacherId, (id) =>
    db
      .select({ id: teachers.id })
      .from(teachers)
      .innerJoin(teacherSchools, eq(teacherSchools.teacherId, teachers.id))
      .where(and(eq(teachers.id, id), eq(teacherSchools.subSchoolId, subSchoolId))),
  );
}
