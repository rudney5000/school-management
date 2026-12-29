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
  ['GET /api/statistics/fees', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['GET /api/statistics/fees/export', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['GET /api/cash/expenses', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['GET /api/cash/journal', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['GET /api/cash/journal/export', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['GET /api/payroll', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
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
  ['GET /api/schools/', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],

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
  ['GET /api/attendances/students/my-children', 'elsewhere', 'foreign-addressed-ids-last.test.ts'],
  [
    'GET /api/attendances/teachers/my-children-teachers',
    'elsewhere',
    'foreign-addressed-ids-last.test.ts',
  ],
  ['GET /api/chats/contactable-staff', 'elsewhere', 'foreign-addressed-ids-last.test.ts'],

  ['POST /api/cards/:id/revoke', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['POST /api/cash/expenses/:id/void', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['PATCH /api/payroll/:id', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['POST /api/payroll/:id/cancel', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['POST /api/payroll/:id/pay', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['POST /api/change-requests/:id/decision', 'elsewhere', 'foreign-addressed-ids-last.test.ts'],
  ['GET /api/change-requests/targets', 'elsewhere', 'foreign-addressed-ids-last.test.ts'],
  ['PATCH /api/teachers/:id/assignment', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['GET /api/parents/:id/photo', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['PUT /api/parents/:id/photo', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['GET /api/students/:id/photo', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['PUT /api/students/:id/photo', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['GET /api/teachers/:id/photo', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['PUT /api/teachers/:id/photo', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  [
    'GET /api/sub-schools/:id/logo',
    'public',
    'open by design, as the name of the school: school-logo.test.ts',
  ],
  ['PUT /api/sub-schools/:id/logo', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['PUT /api/sub-schools/:id/theme', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],
  ['GET /api/sub-schools/', 'elsewhere', 'foreign-addressed-ids-money.test.ts'],

  ['GET /api/documents/assets/:id/content', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  ['DELETE /api/documents/assets/:id', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  ['PATCH /api/staff-accounts/:userId', 'elsewhere', 'staff-accounts.test.ts'],
  ['POST /api/staff-accounts/:userId/activate', 'elsewhere', 'staff-accounts.test.ts'],
  ['POST /api/staff-accounts/:userId/code', 'elsewhere', 'staff-accounts.test.ts'],
  ['POST /api/staff-accounts/:userId/deactivate', 'elsewhere', 'staff-accounts.test.ts'],
  ['DELETE /api/documents/folders/:id', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  ['PATCH /api/documents/folders/:id', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  ['POST /api/documents/folders/:id/move', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  ['DELETE /api/documents/templates/:id', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  ['GET /api/documents/templates/:id', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  [
    'GET /api/documents/templates/:id/versions',
    'elsewhere',
    'foreign-addressed-ids-documents.test.ts',
  ],
  ['PATCH /api/documents/templates/:id', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  [
    'POST /api/documents/templates/:id/activate',
    'elsewhere',
    'foreign-addressed-ids-documents.test.ts',
  ],
  [
    'POST /api/documents/templates/:id/archive',
    'elsewhere',
    'foreign-addressed-ids-documents.test.ts',
  ],
  [
    'POST /api/documents/templates/:id/delegation',
    'elsewhere',
    'foreign-addressed-ids-documents.test.ts',
  ],
  [
    'POST /api/documents/templates/:id/duplicate',
    'elsewhere',
    'foreign-addressed-ids-documents.test.ts',
  ],
  [
    'POST /api/documents/templates/:id/move',
    'elsewhere',
    'foreign-addressed-ids-documents.test.ts',
  ],
  [
    'POST /api/documents/templates/:id/preview',
    'elsewhere',
    'foreign-addressed-ids-documents.test.ts',
  ],
  [
    'POST /api/documents/templates/:id/publish',
    'elsewhere',
    'foreign-addressed-ids-documents.test.ts',
  ],
  [
    'PUT /api/documents/templates/:id/draft',
    'elsewhere',
    'foreign-addressed-ids-documents.test.ts',
  ],
  ['GET /api/documents/policies/:id', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  [
    'GET /api/documents/policies/:id/versions',
    'elsewhere',
    'foreign-addressed-ids-documents.test.ts',
  ],
  [
    'POST /api/documents/policies/:id/activate',
    'elsewhere',
    'foreign-addressed-ids-documents.test.ts',
  ],
  [
    'POST /api/documents/policies/:id/archive',
    'elsewhere',
    'foreign-addressed-ids-documents.test.ts',
  ],
  [
    'POST /api/documents/policies/:id/publish',
    'elsewhere',
    'foreign-addressed-ids-documents.test.ts',
  ],
  ['PUT /api/documents/policies/:id/draft', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  ['GET /api/documents/issued/:id', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  ['GET /api/documents/issued/:id/pdf', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  ['GET /api/documents/issued/:id/csv', 'elsewhere', 'results-summary.test.ts'],
  ['POST /api/documents/issued/:id/revoke', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  ['GET /api/documents/issued', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  ['POST /api/documents/outbox/:id/retry', 'elsewhere', 'foreign-addressed-ids-last.test.ts'],
  ['GET /api/documents/outbox', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
  ['GET /api/documents/prefill/:id', 'elsewhere', 'foreign-addressed-ids-documents.test.ts'],
];
