import { and, eq, getTableColumns, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '@/db';
import {
  academicPeriodEvents,
  academicPeriods,
  attachments,
  cities,
  classCourses,
  classes,
  countries,
  courses,
  departments,
  districts,
  curricula,
  curriculumClasses,
  documentFolders,
  documentNumberSequences,
  documentRequests,
  documentParentShares,
  documentSignatures,
  documentPolicies,
  documentPolicyVersions,
  documentRequestableTemplates,
  subSchoolLogos,
  documentTemplates,
  documentTemplateVersions,
  enrollments,
  events,
  examResults,
  exams,
  gradingScales,
  grades,
  issuedDocuments,
  parentStudents,
  parents,
  reports,
  reportStatusHistory,
  schoolServerExports,
  schools,
  schedules,
  studentAttendances,
  students,
  templateAssets,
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
export const SNAPSHOT_FORMAT = 7;
/**
 * The formats a school's server can read: 2 added what the cloud writes about
 * documents, 3 the documents already issued with their numbering, 4 the
 * requests for documents already made, 5 the closings of periods of grades,
 * 6 the programmes, reports and attachments (their files come on demand),
 * 7 the logo of the campus (its picture as base64: JSON has no bytes).
 */
export const READABLE_SNAPSHOT_FORMATS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

/**
 * A campus's data, as a server imports it the first time (ADR-013 D4). Tables
 * come in import order: a row only points to rows of tables listed before it,
 * except references to people or records outside the campus, which the
 * importer must accept as missing.
 */
export type CampusSnapshot = {
  format: number;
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
 * grades offline (ADR-011), and the templates, rules and grading scales that
 * come down from the cloud. Issued documents and their files, curricula and
 * reports come later, with their own transfer.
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

  // What the cloud writes about documents: the group's rows and the campus's own
  // (ADR-011, family 2). A row of another campus of the group never leaves.
  const ofGroupOrCampus = <
    T extends { schoolId: Parameters<typeof eq>[0]; subSchoolId: Parameters<typeof eq>[0] },
  >(
    table: T,
  ) =>
    and(
      eq(table.schoolId, school.id),
      or(isNull(table.subSchoolId), eq(table.subSchoolId, subSchoolId)),
    );
  const templates = await tx
    .select()
    .from(documentTemplates)
    .where(ofGroupOrCampus(documentTemplates));
  const policies = await tx
    .select()
    .from(documentPolicies)
    .where(ofGroupOrCampus(documentPolicies));

  const issued = await tx
    .select()
    .from(issuedDocuments)
    .where(eq(issuedDocuments.subSchoolId, subSchoolId));

  const campusCurricula = await tx
    .select()
    .from(curricula)
    .where(eq(curricula.subSchoolId, subSchoolId));
  const campusReports = await tx.select().from(reports).where(eq(reports.subSchoolId, subSchoolId));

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
    document_folders: await tx
      .select()
      .from(documentFolders)
      .where(eq(documentFolders.schoolId, school.id)),
    document_templates: templates,
    document_template_versions: await tx
      .select()
      .from(documentTemplateVersions)
      .where(inIds(documentTemplateVersions.templateId, ids(templates))),
    template_assets: await tx.select().from(templateAssets).where(ofGroupOrCampus(templateAssets)),
    document_policies: policies,
    document_policy_versions: await tx
      .select()
      .from(documentPolicyVersions)
      .where(inIds(documentPolicyVersions.policyId, ids(policies))),
    grading_scales: await tx.select().from(gradingScales).where(ofGroupOrCampus(gradingScales)),
    document_requestable_templates: await tx
      .select()
      .from(documentRequestableTemplates)
      .where(eq(documentRequestableTemplates.subSchoolId, subSchoolId)),
    sub_school_logos: (
      await tx.select().from(subSchoolLogos).where(eq(subSchoolLogos.subSchoolId, subSchoolId))
    ).map((logo) => ({ ...logo, data: logo.data.toString('base64') })),
    // The numbering above all: the school carries on from it, so none of its
    // documents gets a number the cloud already issued.
    document_number_sequences: await tx
      .select()
      .from(documentNumberSequences)
      .where(eq(documentNumberSequences.subSchoolId, subSchoolId)),
    issued_documents: issued,
    document_requests: await tx
      .select()
      .from(documentRequests)
      .where(eq(documentRequests.subSchoolId, subSchoolId)),
    document_signatures: await tx
      .select()
      .from(documentSignatures)
      .where(eq(documentSignatures.subSchoolId, subSchoolId)),
    document_parent_shares: await tx
      .select()
      .from(documentParentShares)
      .where(inIds(documentParentShares.issuedDocumentId, ids(issued))),
    curricula: campusCurricula,
    curriculum_classes: await tx
      .select()
      .from(curriculumClasses)
      .where(inIds(curriculumClasses.curriculumId, ids(campusCurricula))),
    reports: campusReports,
    report_status_history: await tx
      .select()
      .from(reportStatusHistory)
      .where(inIds(reportStatusHistory.reportId, ids(campusReports))),
    // Of the school's own records only: a chat's or a payment's attachment stays
    // where it is. The files come when first opened, then stay.
    attachments: await tx
      .select()
      .from(attachments)
      .where(
        and(
          sql`${attachments.key} LIKE ${`schools/${subSchoolId}/%`}`,
          inArray(attachments.attachableType, ['enrollment', 'teacher', 'curriculum', 'report']),
        ),
      ),
    academic_period_events: await tx
      .select()
      .from(academicPeriodEvents)
      .where(eq(academicPeriodEvents.subSchoolId, subSchoolId)),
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
