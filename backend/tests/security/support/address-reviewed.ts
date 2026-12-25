/**
 * The routes with an id in their address or their query string that foreign-addressed-ids.test.ts
 * does not call, each with why it is safe. The others are called there, so they are not listed.
 *
 * `read` means someone read the code and found the record looked up inside the campus or the
 * school of the account: it is a review, not a proof. Move a route to the probes when it can be.
 */
export type Reviewed = 'reference-data' | 'public' | 'platform' | 'own' | 'elsewhere' | 'read';

const GEOGRAPHY = ['cities', 'countries', 'departments', 'districts'];

export const REVIEWED: [route: string, why: Reviewed, note: string][] = [
  ['PUT /api/currencies/countries/:countryId', 'platform', 'super_admin only'],
  [
    'GET /api/statistics/fees',
    'read',
    'the campus of the account; the currency is shared platform data',
  ],
  [
    'GET /api/statistics/fees/export',
    'read',
    'the campus of the account; the currency is shared platform data',
  ],
  [
    'GET /api/cash/expenses',
    'read',
    'the campus of the account; the currency is shared platform data',
  ],
  [
    'GET /api/cash/journal',
    'read',
    'the campus of the account; the currency is shared platform data',
  ],
  [
    'GET /api/cash/journal/export',
    'read',
    'the campus of the account; the currency is shared platform data',
  ],
  ['GET /api/payroll', 'read', 'the campus of the account; the currency is shared platform data'],
  ...GEOGRAPHY.flatMap((name): [string, Reviewed, string][] =>
    ['GET', 'PATCH', 'DELETE'].map((method) => [
      `${method} /api/${name}/:id`,
      'reference-data',
      'shared platform data (geography, currencies), not the data of a school',
    ]),
  ),
  ['GET /api/cities/', 'reference-data', 'shared geography'],
  ['GET /api/departments/', 'reference-data', 'shared geography'],
  ['GET /api/districts/', 'reference-data', 'shared geography'],
  [
    'GET /api/schools/',
    'read',
    'schools.controller: anyone but the platform sees their own school',
  ],

  [
    'GET /api/cards/verify/:id',
    'public',
    'what a scanned card shows: valid or not, a name partly hidden',
  ],
  [
    'GET /api/documents/verify/:id',
    'public',
    'what the QR code of a document opens: no grades, no amounts',
  ],
  ['GET /api/reports/track/:token', 'public', 'the secret token of an anonymous report'],

  ['PATCH /api/currencies/:id', 'platform', 'super_admin only'],
  ['DELETE /api/currencies/:id', 'platform', 'super_admin only'],
  ['GET /api/school-signups/:id', 'platform', 'super_admin only'],
  ['POST /api/school-signups/:id/accept', 'platform', 'super_admin only'],
  ['POST /api/school-signups/:id/access-code', 'platform', 'super_admin only'],
  ['POST /api/school-signups/:id/reject', 'platform', 'super_admin only'],

  ['POST /api/notifications/:id/read', 'own', 'looked up with the id of the caller'],
  ['GET /api/documents/mine/:id/pdf', 'own', 'the documents of the caller and their family'],
  ['POST /api/document-requests/mine/:id/cancel', 'own', 'a request of the caller'],

  ['DELETE /api/attachments/:id', 'elsewhere', 'attachments-isolation.test.ts'],
  ['PATCH /api/attachments/:id/reject', 'elsewhere', 'attachments-isolation.test.ts'],
  ['PATCH /api/attachments/:id/validate', 'elsewhere', 'attachments-isolation.test.ts'],
  ['GET /api/attachments/', 'elsewhere', 'attachments-isolation.test.ts'],
  ['DELETE /api/curricula/:id/files/:attachmentId', 'elsewhere', 'curricula-isolation.test.ts'],
  [
    'GET /api/curricula/:id/files/:attachmentId/download',
    'elsewhere',
    'curricula-isolation.test.ts',
  ],
  ['POST /api/curricula/:id/files', 'elsewhere', 'curricula-isolation.test.ts'],
  ['POST /api/curricula/:id/files/presign', 'elsewhere', 'curricula-isolation.test.ts'],
  [
    'POST /api/council/periods/:periodId/classes/:classId/fill',
    'elsewhere',
    'council-decisions.test.ts',
  ],
  [
    'PUT /api/council/periods/:periodId/students/:studentId',
    'elsewhere',
    'council-decisions.test.ts',
  ],
  ['POST /api/document-requests/:id/reject', 'elsewhere', 'document-requests.test.ts'],
  ['PUT /api/document-requests/templates/:templateId', 'elsewhere', 'document-requests.test.ts'],
  ['POST /api/fees/classes/:classId/items', 'elsewhere', 'foreign-references.test.ts'],
  [
    'POST /api/chats/:id/messages/:messageId/forward',
    'elsewhere',
    'foreign-references-fourth.test.ts',
  ],
  ['GET /api/attendances/students/my-children', 'read', 'the children of the parent only'],
  ['GET /api/attendances/teachers/my-children-teachers', 'read', 'the children of the parent only'],
  ['GET /api/chats/contactable-staff', 'read', 'a parent, for one of their own children'],

  ['POST /api/cards/:id/revoke', 'read', 'cards.service: the card is looked up in the campus'],
  [
    'POST /api/cash/expenses/:id/void',
    'read',
    'cash.service: the expense is looked up in the campus',
  ],
  ['PATCH /api/payroll/:id', 'read', 'payroll.service rowOf(id, subSchoolId)'],
  ['POST /api/payroll/:id/cancel', 'read', 'payroll.service rowOf(id, subSchoolId)'],
  ['POST /api/payroll/:id/pay', 'read', 'payroll.service rowOf(id, subSchoolId)'],
  [
    'POST /api/change-requests/:id/decision',
    'read',
    'change-requests.service: the row is looked up in the campus',
  ],
  [
    'GET /api/change-requests/targets',
    'read',
    'change-requests.service: the subjects are looked up in the campus',
  ],
  [
    'PATCH /api/teachers/:id/assignment',
    'read',
    'teachers.service: the teacher of this campus only',
  ],
  ['GET /api/parents/:id/photo', 'read', 'the photo services look the person up in the campus'],
  ['PUT /api/parents/:id/photo', 'read', 'the photo services look the person up in the campus'],
  ['GET /api/students/:id/photo', 'read', 'the photo services look the person up in the campus'],
  ['PUT /api/students/:id/photo', 'read', 'the photo services look the person up in the campus'],
  ['GET /api/teachers/:id/photo', 'read', 'the photo services look the person up in the campus'],
  ['PUT /api/teachers/:id/photo', 'read', 'the photo services look the person up in the campus'],
  [
    'GET /api/sub-schools/:id/logo',
    'read',
    'sub-schools.controller refuses a campus of another school',
  ],
  [
    'PUT /api/sub-schools/:id/logo',
    'read',
    'sub-schools.controller refuses a campus of another school',
  ],
  [
    'PUT /api/sub-schools/:id/theme',
    'read',
    'sub-schools.controller refuses a campus of another school',
  ],
  ['GET /api/sub-schools/', 'read', 'sub-schools.controller lists the school of the account'],

  [
    'DELETE /api/documents/folders/:id',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  ['PATCH /api/documents/folders/:id', 'read', 'the documents package: canAccess(actor, schoolId)'],
  [
    'POST /api/documents/folders/:id/move',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'DELETE /api/documents/templates/:id',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  ['GET /api/documents/templates/:id', 'read', 'the documents package: canAccess(actor, schoolId)'],
  [
    'GET /api/documents/templates/:id/versions',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'PATCH /api/documents/templates/:id',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'POST /api/documents/templates/:id/activate',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'POST /api/documents/templates/:id/archive',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'POST /api/documents/templates/:id/delegation',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'POST /api/documents/templates/:id/duplicate',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'POST /api/documents/templates/:id/move',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'POST /api/documents/templates/:id/preview',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'POST /api/documents/templates/:id/publish',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'PUT /api/documents/templates/:id/draft',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  ['GET /api/documents/policies/:id', 'read', 'the documents package: canAccess(actor, schoolId)'],
  [
    'GET /api/documents/policies/:id/versions',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'POST /api/documents/policies/:id/activate',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'POST /api/documents/policies/:id/archive',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'POST /api/documents/policies/:id/publish',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'PUT /api/documents/policies/:id/draft',
    'read',
    'the documents package: canAccess(actor, schoolId)',
  ],
  [
    'GET /api/documents/issued/:id',
    'read',
    'documents.controller ownDocument: the campus of the token',
  ],
  [
    'GET /api/documents/issued/:id/pdf',
    'read',
    'documents.controller ownDocument: the campus of the token',
  ],
  [
    'POST /api/documents/issued/:id/revoke',
    'read',
    'documents.controller ownDocument: the campus of the token',
  ],
  [
    'GET /api/documents/issued',
    'read',
    'issuing.list(actor, schoolId, …): the school of the account',
  ],
  [
    'POST /api/documents/outbox/:id/retry',
    'read',
    'the documents package: canAccess(actor, entry.schoolId)',
  ],
  [
    'GET /api/documents/outbox',
    'read',
    'outbox.list(actor, schoolId, …): the school of the account',
  ],
  [
    'GET /api/documents/prefill/:id',
    'read',
    'studentPrefill(campus, id): the student of the campus only',
  ],
];
