import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import {
  academicPeriods,
  classes,
  conversations,
  courses,
  events,
  exams,
  parents,
  schedules,
  students,
  teacherSchools,
} from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';

type Id = string | null | undefined;

/** What a request may point at by its id. Each one is a single id, or a list for `...Ids`. */
type References = {
  studentId?: Id;
  studentIds?: Id[];
  parentId?: Id;
  parentIds?: Id[];
  classId?: Id;
  classIds?: Id[];
  courseId?: Id;
  courseIds?: Id[];
  teacherId?: Id;
  teacherIds?: Id[];
  academicPeriodId?: Id;
  scheduleId?: Id;
  examId?: Id;
  eventId?: Id;
  conversationId?: Id;
};

const unique = (...lists: (Id | Id[])[]): string[] => [
  ...new Set(
    lists
      .flatMap((entry) => (Array.isArray(entry) ? entry : [entry]))
      .filter((id): id is string => !!id),
  ),
];

/** How to count the ids of a kind that belong to the campus. */
type Lookup = (ids: string[], subSchoolId: string) => Promise<{ id: string }[]>;

const inCampus =
  (
    table: { id: any; subSchoolId: any }, // eslint-disable-line @typescript-eslint/no-explicit-any
  ): Lookup =>
  (ids, subSchoolId) =>
    db
      .select({ id: table.id })
      .from(table as typeof students)
      .where(and(inArray(table.id, ids), eq(table.subSchoolId, subSchoolId)));

const LOOKUPS: Record<string, { what: string; find: Lookup }> = {
  students: { what: 'Élève', find: inCampus(students) },
  parents: { what: 'Parent', find: inCampus(parents) },
  classes: { what: 'Classe', find: inCampus(classes) },
  courses: { what: 'Matière', find: inCampus(courses) },
  periods: { what: 'Période', find: inCampus(academicPeriods) },
  schedules: { what: 'Créneau', find: inCampus(schedules) },
  exams: { what: 'Examen', find: inCampus(exams) },
  events: { what: 'Événement', find: inCampus(events) },
  conversations: { what: 'Conversation', find: inCampus(conversations) },
  // A teacher belongs to a campus through the school they work in.
  teachers: {
    what: 'Enseignant',
    find: (ids, subSchoolId) =>
      db
        .select({ id: teacherSchools.teacherId })
        .from(teacherSchools)
        .where(
          and(inArray(teacherSchools.teacherId, ids), eq(teacherSchools.subSchoolId, subSchoolId)),
        ),
  },
};

/**
 * Checks that what a request points at by its id belongs to the campus it works in. An id from
 * another campus or another school reads as not found, as if it did not exist: the body is the
 * client's word, and an id it holds is not thereby its own.
 */
export async function assertInCampus(subSchoolId: string, refs: References): Promise<void> {
  const wanted: [keyof typeof LOOKUPS, string[]][] = [
    ['students', unique(refs.studentId, refs.studentIds)],
    ['parents', unique(refs.parentId, refs.parentIds)],
    ['classes', unique(refs.classId, refs.classIds)],
    ['courses', unique(refs.courseId, refs.courseIds)],
    ['teachers', unique(refs.teacherId, refs.teacherIds)],
    ['periods', unique(refs.academicPeriodId)],
    ['schedules', unique(refs.scheduleId)],
    ['exams', unique(refs.examId)],
    ['events', unique(refs.eventId)],
    ['conversations', unique(refs.conversationId)],
  ];

  for (const [kind, ids] of wanted) {
    if (ids.length === 0) continue;
    const { what, find } = LOOKUPS[kind]!;
    const found = new Set((await find(ids, subSchoolId)).map((row) => row.id));
    if (ids.some((id) => !found.has(id))) {
      throw new AppError('NOT_FOUND', `${what} introuvable`, 404);
    }
  }
}
