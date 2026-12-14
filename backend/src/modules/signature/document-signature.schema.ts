import { z } from 'zod';

/**
 * The documents signed here. The others (enrollment sheet, teacher contract…)
 * are issued by the document engine, which numbers, signs and stores them.
 */
export const DOCUMENT_TYPES = ['bulletin'] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export interface DocumentParamsMap {
  bulletin: BulletinSignDto;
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

export const documentTypeParamSchema = z.object({
  documentType: z.enum(DOCUMENT_TYPES),
});

export const bulletinStatusQuerySchema = bulletinSignSchema;

export const signatureStatusQuerySchema = z.object({}).passthrough();

export const signDocumentSchema = z.object({}).passthrough();
export const batchSignBulletinSchema = bulletinSignSchema.omit({ studentId: true });

export type DocumentSignatureParamsDto = z.infer<typeof documentSignatureParamsSchema>;
export type RevokeSignatureDto = z.infer<typeof revokeSignatureSchema>;
export type BulletinSignDto = z.infer<typeof bulletinSignSchema>;
