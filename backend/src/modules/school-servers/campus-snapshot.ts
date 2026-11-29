import { and, eq, getTableColumns, inArray, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '@/db';
import {
  academicPeriods,
  cities,
  classCourses,
  classes,
  countries,
  courses,
  departments,
  districts,
  enrollments,
  events,
  examResults,
  exams,
  grades,
  parentStudents,
  parents,
  schoolServerExports,
  schools,
  schedules,
  studentAttendances,
  students,
  subSchools,
  teacherAttendances,
  teacherSchools,
  teachers,
  userIdentifiers,
  users,
  workers,
} from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';

/** Bumped whenever the shape changes, so a server knows what it is importing. */
export const SNAPSHOT_FORMAT = 1;

/**
 * A campus's data, as a server imports it the first time (ADR-013 D4). Tables
 * come in import order: a row only points to rows of tables listed before it,
 * except references to people or records outside the campus, which the
 * importer must accept as missing.
 */
export type CampusSnapshot = {
  format: typeof SNAPSHOT_FORMAT;
  subSchoolId: string;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
};

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

/** `inArray` with an empty list matches nothing, rather than failing. */
const inIds = (column: Parameters<typeof inArray>[0], values: string[]): SQL =>
  values.length > 0 ? inArray(column, values) : sql`false`;

/**
 * What a campus's server needs to sign people in, take attendance and enter
 * grades offline (ADR-011: attendance and grades first). Files, curricula,
 * documents and reports come later, with their own transfer.
 *
 * Accounts carry their password hashes, so people keep their password on the
 * school's server (option A, ADR-010 D4). Super-admins, who belong to the whole
 * platform, never leave the cloud.
 */
async function readCampus(tx: Tx, subSchoolId: string): Promise<CampusSnapshot['tables']> {
  const [campus] = await tx.select().from(subSchools).where(eq(subSchools.id, subSchoolId));
  if (!campus) throw new AppError('NOT_FOUND', 'Campus introuvable', 404);

  // Where the campus is: the school, and up to its country.
  const [school] = await tx.select().from(schools).where(eq(schools.id, campus.schoolId));
  const [district] = await tx.select().from(districts).where(eq(districts.id, school.districtId));
  const [city] = await tx.select().from(cities).where(eq(cities.id, district.cityId));
  const [department] = await tx
    .select()
    .from(departments)
    .where(eq(departments.id, city.departmentId));
  const [country] = await tx.select().from(countries).where(eq(countries.id, department.countryId));

  // People of the campus.
  const campusWorkers = await tx.select().from(workers).where(eq(workers.subSchoolId, subSchoolId));
  const campusTeacherLinks = await tx
    .select()
    .from(teacherSchools)
    .where(eq(teacherSchools.subSchoolId, subSchoolId));
  const campusTeachers = await tx
    .select()
    .from(teachers)
    .where(
      inIds(
        teachers.id,
        campusTeacherLinks.map((link) => link.teacherId),
      ),
    );
  const campusParents = await tx.select().from(parents).where(eq(parents.subSchoolId, subSchoolId));
  const campusStudents = await tx
    .select()
    .from(students)
    .where(eq(students.subSchoolId, subSchoolId));
  const studentIds = ids(campusStudents);
  const campusParentLinks = await tx
    .select()
    .from(parentStudents)
    .where(inIds(parentStudents.studentId, studentIds));

  // Their accounts: whoever is one of the campus's people, never a super-admin.
  const campusUsers = await tx
    .select(getTableColumns(users))
    .from(users)
    .where(
      and(
        ne(users.role, 'super_admin'),
        or(
          inIds(users.workerId, ids(campusWorkers)),
          inIds(users.teacherId, ids(campusTeachers)),
          inIds(users.studentId, studentIds),
          inIds(users.parentId, ids(campusParents)),
        ),
      ),
    );
  const campusIdentifiers = await tx
    .select()
    .from(userIdentifiers)
    .where(inIds(userIdentifiers.userId, ids(campusUsers)));

  // School life.
  const campusClasses = await tx.select().from(classes).where(eq(classes.subSchoolId, subSchoolId));
  const campusExams = await tx.select().from(exams).where(eq(exams.subSchoolId, subSchoolId));

  return {
    countries: [country],
    departments: [department],
    cities: [city],
    districts: [district],
    schools: [school],
    sub_schools: [campus],
    workers: campusWorkers,
    teachers: campusTeachers,
    teacher_schools: campusTeacherLinks,
    parents: campusParents,
    students: campusStudents,
    parent_students: campusParentLinks,
    users: campusUsers,
    user_identifiers: campusIdentifiers,
    academic_periods: await tx
      .select()
      .from(academicPeriods)
      .where(eq(academicPeriods.subSchoolId, subSchoolId)),
    courses: await tx.select().from(courses).where(eq(courses.subSchoolId, subSchoolId)),
    classes: campusClasses,
    class_courses: await tx
      .select()
      .from(classCourses)
      .where(inIds(classCourses.classId, ids(campusClasses))),
    // Archived ones too: they are the students' history (ADR-011).
    enrollments: await tx
      .select()
      .from(enrollments)
      .where(inIds(enrollments.studentId, studentIds)),
    schedules: await tx.select().from(schedules).where(eq(schedules.subSchoolId, subSchoolId)),
    events: await tx.select().from(events).where(eq(events.subSchoolId, subSchoolId)),
    exams: campusExams,
    exam_results: await tx
      .select()
      .from(examResults)
      .where(inIds(examResults.examId, ids(campusExams))),
    grades: await tx.select().from(grades).where(eq(grades.subSchoolId, subSchoolId)),
    student_attendances: await tx
      .select()
      .from(studentAttendances)
      .where(eq(studentAttendances.subSchoolId, subSchoolId)),
    teacher_attendances: await tx
      .select()
      .from(teacherAttendances)
      .where(eq(teacherAttendances.subSchoolId, subSchoolId)),
  };
}

/**
 * The campus's data for its server, read as one consistent picture, and the
 * export recorded: it carries password hashes.
 */
export async function exportCampusSnapshot(server: {
  id: string;
  subSchoolId: string;
}): Promise<CampusSnapshot> {
  const tables = await db.transaction((tx) => readCampus(tx, server.subSchoolId), {
    isolationLevel: 'repeatable read',
    accessMode: 'read only',
  });

  const exportedAt = new Date();
  await db.insert(schoolServerExports).values({
    serverId: server.id,
    subSchoolId: server.subSchoolId,
    exportedAt,
    rowCounts: Object.fromEntries(
      Object.entries(tables).map(([name, rows]) => [name, rows.length]),
    ),
  });

  return {
    format: SNAPSHOT_FORMAT,
    subSchoolId: server.subSchoolId,
    exportedAt: exportedAt.toISOString(),
    tables,
  };
}
