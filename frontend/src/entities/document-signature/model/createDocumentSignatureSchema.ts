import { z } from 'zod';
import { getErrorMessage } from '@shared/lib';

export const DOCUMENT_TYPES = ['bulletin'] as const;

export const pdfLocaleSchema = z.enum(['fr', 'en', 'ru', 'ln']);

export const bulletinSignSchema = z.object({
  subSchoolId: z.string().uuid(getErrorMessage('validation.invalidUuid')),
  classId: z.string().uuid(getErrorMessage('validation.invalidUuid')),
  studentId: z.string().uuid(getErrorMessage('validation.invalidUuid')),
  academicPeriodId: z.string().uuid(getErrorMessage('validation.invalidUuid')),
});

export const batchSignBulletinSchema = bulletinSignSchema.omit({ studentId: true });

export const revokeSignatureSchema = z.object({
  reason: z.string().min(3, 'Minimum 3 caractères').max(500),
});

export const bulletinPdfQuerySchema = bulletinSignSchema.extend({
  locale: pdfLocaleSchema,
  preview: z.boolean().optional(),
});

export type BatchSignBulletinDto = z.infer<typeof batchSignBulletinSchema>;
export type BulletinSignDto = z.infer<typeof bulletinSignSchema>;
export type RevokeSignatureDto = z.infer<typeof revokeSignatureSchema>;
export type BulletinPdfQueryDto = z.infer<typeof bulletinPdfQuerySchema>;
