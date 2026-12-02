import { z } from 'zod';

export const DOCUMENT_TYPES = [
  'bulletin',
  'enrollment',
  'certificate',
  'teacher_contract',
  'payment_receipt',
] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export interface DocumentParamsMap {
  bulletin: BulletinSignDto;
  enrollment: EnrollmentSignDto;
  certificate: CertificateSignDto;
  teacher_contract: TeacherContractSignDto;
  payment_receipt: PaymentReceiptSignDto;
}

export interface SignatureScope {
  documentType: DocumentType;
  documentId?: string;
  documentRef?: Record<string, string>;
  subSchoolId: string;
  classId?: string;
  studentId?: string;
}

export interface DocumentSignatureStrategy<T extends DocumentType> {
  allowedSignerRoles: readonly string[];
  resolveScope(params: DocumentParamsMap[T]): Promise<SignatureScope>;
  assertReadyToSign(scope: SignatureScope): Promise<void>;
  computeContentHash(scope: SignatureScope): Promise<string>;
  /**
   * Whether the document cannot be official yet (a report card of a period still
   * open). A signature given before does not count while this is true.
   */
  awaitingClosure?(scope: SignatureScope): Promise<boolean>;
  resolveBatchTargets?(batchParams: Partial<DocumentParamsMap[T]>): Promise<DocumentParamsMap[T][]>;
}

export const documentSignatureParamsSchema = z.object({
  id: z.string().uuid('Invalid signature ID'),
});

export const revokeSignatureSchema = z.object({
  reason: z.string().min(3, 'Reason is required').max(500),
});

export const bulletinSignSchema = z.object({
  subSchoolId: z.string().uuid('Invalid sub-school ID'),
  classId: z.string().uuid('Invalid class ID'),
  studentId: z.string().uuid('Invalid student ID'),
  academicPeriodId: z.string().uuid('Invalid academic period ID'),
});

export const enrollmentSignSchema = z.object({
  subSchoolId: z.string().uuid('Invalid sub-school ID'),
  enrollmentId: z.string().uuid('Invalid enrollment ID'),
  studentId: z.string().uuid('Invalid student ID'),
});

export const certificateSignSchema = z.object({
  subSchoolId: z.string().uuid('Invalid sub-school ID'),
  certificateId: z.string().uuid('Invalid certificate ID'),
  studentId: z.string().uuid('Invalid student ID'),
});

export const teacherContractSignSchema = z.object({
  subSchoolId: z.string().uuid('Invalid sub-school ID'),
  teacherId: z.string().uuid('Invalid teacher ID'),
});

export const paymentReceiptSignSchema = z.object({
  subSchoolId: z.string().uuid('Invalid sub-school ID'),
  paymentId: z.string().uuid('Invalid payment ID'),
  studentId: z.string().uuid('Invalid student ID'),
});

export const documentTypeParamSchema = z.object({
  documentType: z.enum(DOCUMENT_TYPES),
});

export const bulletinStatusQuerySchema = bulletinSignSchema;

export const enrollmentStatusQuerySchema = enrollmentSignSchema;

export const certificateStatusQuerySchema = certificateSignSchema;

export const signatureStatusQuerySchema = z.object({}).passthrough();

export const signDocumentSchema = z.object({}).passthrough();
export const teacherContractStatusQuerySchema = teacherContractSignSchema;
export const batchSignBulletinSchema = bulletinSignSchema.omit({ studentId: true });

export type PaymentReceiptSignDto = z.infer<typeof paymentReceiptSignSchema>;
export type DocumentSignatureParamsDto = z.infer<typeof documentSignatureParamsSchema>;
export type RevokeSignatureDto = z.infer<typeof revokeSignatureSchema>;
export type BulletinSignDto = z.infer<typeof bulletinSignSchema>;
export type EnrollmentSignDto = z.infer<typeof enrollmentSignSchema>;
export type CertificateSignDto = z.infer<typeof certificateSignSchema>;
export type TeacherContractSignDto = z.infer<typeof teacherContractSignSchema>;
