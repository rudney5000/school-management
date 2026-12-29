export type IssuedDocumentType =
  | 'bulletin'
  | 'receipt'
  | 'certificate'
  | 'diploma'
  | 'enrollment'
  | 'teacher_contract'
  | 'payslip'
  | 'results_summary'
  | 'reenrollment'
  | 'supplies'
  | 'free';

/** What GET /documents/verify/:id returns: identity only, never grades or amounts. */
export interface DocumentVerification {
  id: string;
  documentType: IssuedDocumentType;
  number: string;
  schoolName: string;
  /** Partly masked: "M*** K*** M***". */
  holderName: string | null;
  /** YYYY-MM-DD, in the school's time zone. */
  issuedAt: string;
  status: 'issued' | 'revoked';
  revokedAt: string | null;
  /** Number of the document that corrects this one. */
  replacedBy: string | null;
}

/** Who issued or revoked a document. */
export interface DocumentAccount {
  name: string;
  role: string;
}

/** A document as the staff sees it, in GET /documents/issued. */
export interface IssuedDocument {
  id: string;
  subSchoolId: string;
  documentType: IssuedDocumentType;
  number: string;
  subjectId: string | null;
  templateId: string;
  templateVersion: number;
  /** Frozen data printed on the document; its shape depends on the type. */
  payload: {
    student?: { fullName: string };
    class?: { name: string };
    period?: { name: string; schoolYear: string };
    totals?: { percent: number };
    /** What a results summary covers: the names of its classes. */
    scope?: { classes: string };
    /** The enrollment a fiche d'inscription was issued for. */
    enrollment?: { id: string; date: string; schoolYear: string };
    /** The teacher a contract was issued for, and the assignment it covers. */
    teacher?: { id: string; fullName: string };
    contract?: { id: string; type: string; schoolYear: string };
  };
  status: 'issued' | 'revoked';
  revokedAt: string | null;
  revokedReason: string | null;
  replacesId: string | null;
  issuedAt: string;
  issuedByAccount: DocumentAccount | null;
  /** Null while issued, and for documents revoked before this was recorded. */
  revokedByAccount: DocumentAccount | null;
}

/** A document as a student or a parent sees it, in GET /documents/mine. */
export interface FamilyDocument {
  id: string;
  number: string;
  documentType: IssuedDocumentType;
  /** The name of the template it was made from. */
  title: string;
  studentName: string;
  issuedAt: string;
}

/** What GET /documents/context announces, by variable group. */
export interface IssueContext {
  school: {
    name: string;
    code: string;
    city: string;
    country: string;
    currency: string;
    ministry: string;
    /** The colour the campus chose, when it chose one. */
    color?: string;
  };
  document: { signerTitle: string; signerName: string };
}

export interface IssueBulletinDto {
  /** The family's request this report card answers. */
  requestId?: string;
  subSchoolId: string;
  studentId: string;
  classId: string;
  academicPeriodId: string;
  replaces?: { id: string; reason: string };
}

/** The fiche d'inscription issued for one enrollment of one student. */
export interface IssueEnrollmentDto {
  subSchoolId: string;
  studentId: string;
  enrollmentId: string;
}

/** The contract of one teacher at one campus. */
export interface IssueTeacherContractDto {
  subSchoolId: string;
  teacherId: string;
}

/** The results of a term for the classes of a campus: every class when none is named. */
export interface IssueResultsSummaryDto {
  subSchoolId: string;
  academicPeriodId: string;
  classIds?: string[];
  /** Only the girls or only the boys. */
  sex?: 'F' | 'M';
  /** The average of this course instead of the term's. */
  courseId?: string;
}

/** The payslip of one line of the payroll, once it was paid. */
export interface IssuePayslipDto {
  subSchoolId: string;
  payrollId: string;
}

export interface IssuedDocumentFilters {
  documentType?: IssuedDocumentType;
  subjectId?: string;
  /** Any of these subjects: the documents of a whole class in one request. */
  subjectIds?: string[];
  /** At most this many, most recent first (the server caps it at 200). */
  limit?: number;
}

export type IssuedDocumentLocale = 'fr' | 'en' | 'ru' | 'ln';

/** The same document rendered without issuing it. */
export interface PreviewIssueDto {
  type: IssuedDocumentType;
  subSchoolId: string;
  params: Record<string, unknown>;
  templateId?: string;
  fields?: Record<string, string>;
  locale?: IssuedDocumentLocale;
}

export interface DocumentTemplate {
  id: string;
  schoolId: string;
  /** null: the template of the whole group. */
  subSchoolId: string | null;
  documentType: IssuedDocumentType;
  name: string;
  folderId: string | null;
  position: number;
  draftLayout: Record<string, unknown> | null;
  activeVersion: number | null;
  /** Whether the secretary and the admin may issue it. */
  delegable: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateVersion {
  templateId: string;
  version: number;
  layout: Record<string, unknown>;
  note: string | null;
  publishedAt: string;
}

export interface TemplateStarter {
  key: string;
  name: string;
  documentType: IssuedDocumentType;
}

export interface DocumentFolder {
  id: string;
  parentId: string | null;
  name: string;
  position: number;
  updatedAt: string;
}

export interface TemplateLibrary {
  folders: DocumentFolder[];
  templates: DocumentTemplate[];
}

/** What a template of a type may contain (GET /documents/types/:type). */
export interface DocumentList {
  path: string;
  fields: Array<{ path: string; kind: 'text' | 'number' | 'date'; nullable: boolean }>;
}

export interface DocumentTypeInfo {
  key: IssuedDocumentType;
  variables: Array<{ path: string; kind: 'text' | 'number' | 'date'; nullable: boolean }>;
  /** The lists of the document a table can be built on, with the values of their rows. */
  lists: DocumentList[];
  blocks: string[];
  requiredBlocks: string[];
  /** Data the previews are drawn with. */
  sample: Record<string, unknown>;
}

/** What an image of the school is used for on a document. */
export type DocumentAssetKind = 'logo' | 'stamp' | 'signature' | 'image' | 'background';

/** An image the school uploaded for its documents; the picture itself is fetched apart. */
export interface DocumentAsset {
  id: string;
  kind: DocumentAssetKind;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  createdAt: string;
}
