/** The documents signed through this module: the others are issued by the document engine. */
export const DOCUMENT_TYPES = ['bulletin'] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export type SignatureStatus = 'active' | 'revoked';

export type PdfLocale = 'fr' | 'en' | 'ru' | 'ln';

export type DocumentSignature = {
  id: string;
  documentType: DocumentType;
  documentId: string | null;
  documentRef: Record<string, string> | null;
  subSchoolId: string;
  classId: string | null;
  studentId: string | null;
  signedByUserId: string;
  signedByRole: string;
  contentHash: string;
  status: SignatureStatus;
  revokedAt: string | null;
  revokedReason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  signedAt: string;
  createdAt: string;
  updatedAt: string;
};

export type SignatureStatusResult =
  // `awaitingClosure`: a report card of a period still open, which cannot be official yet.
  | { isSigned: false; awaitingClosure?: boolean }
  | { isSigned: true; signature: DocumentSignature; isStale: boolean; awaitingClosure?: boolean };

export type BulletinSignParams = {
  subSchoolId: string;
  classId: string;
  studentId: string;
  academicPeriodId: string;
};

export type BulletinPdfParams = BulletinSignParams & { locale: PdfLocale };

export type DocumentPdfParamsMap = {
  bulletin: BulletinPdfParams;
};
