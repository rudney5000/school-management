import { describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { referenceFieldsOf } from './support/write-routes';

/**
 * Every write that names another record by its id is a way to reach what belongs to another school
 * (ten holes of that kind were found in #207 to #213). A route cannot be added with such a field
 * until someone decides how it stays inside the account's school, and says so here.
 *
 * This list is read by a person, not proven: the test only fails for a field nobody has looked at.
 * The checks themselves are the tests of tests/security/foreign-references*.test.ts.
 */
const CHECKS = {
  campus: 'looked up inside the campus of the account (assertInCampus, or a scoped query)',
  school: 'looked up inside the school of the account (its campuses, templates, folders, accounts)',
  membership: 'the caller must be a member of the conversation it points at',
  overridden: 'the server replaces it with the campus of the account',
  resolver: 'resolved through the attachment resolvers, which scope it to the account',
  'reference-data': 'shared platform data (geography, currencies), not the data of a school',
  sync: 'a batch of a school server, checked against its campus by receiveSync',
  unused: 'accepted but never read: nothing follows it',
} as const;

type Check = keyof typeof CHECKS;

const REVIEWED: [route: string, fields: string[], check: Check][] = [
  ['PUT /api/currencies/countries/:countryId', ['currencyId'], 'reference-data'],
  ['POST /api/cash/expenses', ['currencyId'], 'reference-data'],
  ['PATCH /api/payroll/:id', ['currencyId'], 'reference-data'],
  ['POST /api/fees/classes/:classId/items', ['currencyId'], 'reference-data'],
  ['PATCH /api/fees/items/:id', ['currencyId'], 'reference-data'],
  ['POST /api/fees/students/:studentId/payments', ['currencyId'], 'reference-data'],
  ['PATCH /api/attendances/students/:id', ['classId', 'courseId', 'teacherId'], 'campus'],
  ['PATCH /api/cities/:id', ['departmentId'], 'reference-data'],
  ['PATCH /api/courses/:id', ['teacherId'], 'campus'],
  ['PATCH /api/curricula/:id', ['classIds[]', 'courseId'], 'campus'],
  ['PATCH /api/departments/:id', ['countryId'], 'reference-data'],
  ['PATCH /api/districts/:id', ['cityId'], 'reference-data'],
  ['PATCH /api/exams/:id', ['academicPeriodId', 'classId', 'courseId', 'retakeOfExamId'], 'campus'],
  ['PATCH /api/fees/items/:id', ['academicPeriodId'], 'campus'],
  ['PATCH /api/grades/:id', ['classId', 'teacherId'], 'campus'],
  ['PATCH /api/parents/:id', ['studentIds[]'], 'campus'],
  ['PATCH /api/parents/:id', ['userId'], 'school'],
  ['PATCH /api/reports/:id/assign', ['assignedToId'], 'school'],
  ['PATCH /api/schedules/:id', ['classId', 'courseId', 'teacherId'], 'campus'],
  ['PATCH /api/schedules/:id', ['subSchoolId'], 'school'],
  ['PATCH /api/students/:id', ['classId', 'parentId'], 'campus'],
  ['PATCH /api/workers/:id', ['userId'], 'unused'],
  ['POST /api/academic-periods/', ['subSchoolId'], 'overridden'],
  ['POST /api/announcements/', ['classIds[]'], 'campus'],
  ['POST /api/attachments/confirm', ['attachableId'], 'resolver'],
  ['POST /api/attachments/presign', ['attachableId'], 'resolver'],
  ['POST /api/attendances/students/', ['classId', 'courseId', 'studentId', 'teacherId'], 'campus'],
  ['POST /api/attendances/students/', ['subSchoolId'], 'school'],
  [
    'POST /api/attendances/students/bulk',
    ['records[].classId', 'records[].courseId', 'records[].studentId', 'records[].teacherId'],
    'campus',
  ],
  ['POST /api/attendances/students/bulk', ['subSchoolId'], 'school'],
  ['POST /api/attendances/teachers/', ['subSchoolId'], 'school'],
  ['POST /api/attendances/teachers/', ['teacherId'], 'campus'],
  ['POST /api/attendances/teachers/bulk', ['records[].teacherId'], 'campus'],
  ['POST /api/attendances/teachers/bulk', ['subSchoolId'], 'school'],
  ['POST /api/auth/register', ['parentId', 'studentId', 'teacherId', 'workerId'], 'campus'],
  ['POST /api/staff-accounts/', ['workerId'], 'campus'],
  ['POST /api/cards/issue', ['studentIds[]'], 'campus'],
  ['POST /api/change-requests/', ['rowId'], 'campus'],
  ['POST /api/chats/', ['classId', 'courseId'], 'campus'],
  ['POST /api/chats/', ['memberIds[]'], 'school'],
  ['POST /api/chats/', ['subSchoolId'], 'school'],
  ['POST /api/chats/:id/members', ['memberIds[]'], 'school'],
  ['POST /api/chats/:id/messages', ['replyToId'], 'membership'],
  ['POST /api/chats/:id/messages/:messageId/forward', ['targetConversationId'], 'membership'],
  ['POST /api/chats/:id/messages/:messageId/thread', ['replyToId'], 'unused'],
  ['POST /api/cities/', ['departmentId'], 'reference-data'],
  ['POST /api/classes/', ['subSchoolId'], 'school'],
  ['POST /api/classes/:id/courses/copy', ['fromClassId'], 'campus'],
  ['POST /api/courses/', ['subSchoolId'], 'school'],
  ['POST /api/courses/', ['teacherId'], 'campus'],
  ['POST /api/curricula/', ['classIds[]', 'courseId'], 'campus'],
  ['POST /api/departments/', ['countryId'], 'reference-data'],
  ['POST /api/districts/', ['cityId'], 'reference-data'],
  ['POST /api/document-requests/mine', ['academicPeriodId', 'studentId'], 'campus'],
  ['POST /api/document-requests/mine', ['templateId'], 'school'],
  ['POST /api/documents/folders', ['parentId'], 'school'],
  ['POST /api/documents/folders/:id/move', ['parentId'], 'school'],
  [
    'POST /api/documents/issued',
    ['replaces.id', 'requestId', 'subSchoolId', 'templateId'],
    'school',
  ],
  ['POST /api/documents/policies', ['subSchoolId'], 'school'],
  ['POST /api/documents/preview', ['subSchoolId', 'templateId'], 'school'],
  ['POST /api/documents/templates', ['folderId', 'subSchoolId'], 'school'],
  ['POST /api/documents/templates/:id/move', ['folderId'], 'school'],
  ['POST /api/enrollments/', ['classId', 'studentId'], 'campus'],
  ['POST /api/events/', ['subSchoolId'], 'overridden'],
  ['POST /api/exams/', ['academicPeriodId', 'classId', 'courseId', 'retakeOfExamId'], 'campus'],
  ['POST /api/exams/', ['subSchoolId'], 'overridden'],
  ['POST /api/exams/results/bulk', ['examId', 'results[].studentId'], 'campus'],
  ['POST /api/fees/classes/:classId/items', ['academicPeriodId'], 'campus'],
  [
    'POST /api/grades/',
    ['academicPeriodId', 'classId', 'courseId', 'studentId', 'teacherId'],
    'campus',
  ],
  ['POST /api/grades/', ['subSchoolId'], 'overridden'],
  [
    'POST /api/live-sessions/',
    ['classId', 'conversationId', 'courseId', 'eventId', 'examId', 'scheduleId'],
    'campus',
  ],
  ['POST /api/parents/', ['studentIds[]'], 'campus'],
  ['POST /api/parents/', ['userId'], 'school'],
  ['POST /api/parents/', ['subSchoolId'], 'school'],
  ['POST /api/payments/', ['studentId'], 'campus'],
  [
    'POST /api/promotions/',
    ['departures[].studentId', 'fromClassId', 'moves[].studentId', 'moves[].toClassId'],
    'campus',
  ],
  ['POST /api/reports/', ['relatedStudentId'], 'campus'],
  ['POST /api/schedules/', ['classId', 'courseId', 'teacherId'], 'campus'],
  ['POST /api/schedules/', ['subSchoolId'], 'school'],
  ['POST /api/school-servers/sync', ['entries[].rowId'], 'sync'],
  ['POST /api/schools/', ['districtId'], 'reference-data'],
  ['POST /api/students/', ['classId', 'parentId'], 'campus'],
  ['POST /api/students/', ['subSchoolId'], 'school'],
  ['POST /api/students/import', ['classId'], 'campus'],
  ['POST /api/students/import', ['subSchoolId'], 'school'],
  ['POST /api/students/matricules', ['subSchoolId'], 'school'],
  ['POST /api/sub-schools/', ['schoolId'], 'school'],
  ['POST /api/teachers/', ['subSchoolId'], 'school'],
  ['POST /api/teachers/:id/assign', ['subSchoolId'], 'school'],
  ['POST /api/video-calls/', ['conversationId'], 'campus'],
  ['POST /api/workers/', ['subSchoolId'], 'school'],
  ['POST /api/workers/', ['userId'], 'unused'],
  ['PUT /api/classes/:id/courses/:courseId', ['teacherId'], 'campus'],
];

const keyOf = (route: string, field: string) => `${route} :: ${field}`;

describe('the ids that write routes accept', () => {
  const routes = referenceFieldsOf(createApp());
  const reviewed = new Map(
    REVIEWED.flatMap(([route, fields, check]) =>
      fields.map((field) => [keyOf(route, field), check] as const),
    ),
  );

  it('are all decided: none is left to the one who reads the code next', () => {
    const undecided = routes
      .filter(({ route, field }) => !reviewed.has(keyOf(route, field)))
      .map(({ route, field }) => keyOf(route, field));

    expect(
      undecided,
      'A write route takes an id nobody has decided about. Keep it inside the school of the ' +
        'account (assertInCampus in shared/utils/campus-ownership.ts), add a test in ' +
        'tests/security/foreign-references*.test.ts, then add it to REVIEWED with how it is kept.',
    ).toEqual([]);
  });

  it('only list what a route still takes', () => {
    const present = new Set(routes.map(({ route, field }) => keyOf(route, field)));
    const stale = [...reviewed.keys()].filter((key) => !present.has(key));

    expect(
      stale,
      'These are not accepted by any route any more: remove them from REVIEWED.',
    ).toEqual([]);
  });

  it('give each decision a known meaning', () => {
    for (const check of reviewed.values()) expect(CHECKS).toHaveProperty(check);
  });
});
