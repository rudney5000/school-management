import { assertDocumentsWrittenHere } from '@/lib/sync/direct-edit';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { documentSignatures } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import type {
  DocumentType,
  DocumentParamsMap,
  SignatureScope,
} from '@/modules/signature/document-signature.schema';
import { getSignatureStrategy } from '@/modules/signature/document-signature.registry';

export type DocumentSignatureRecord = typeof documentSignatures.$inferSelect;

interface SignContext {
  signerRole: string;
  signedByUserId: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface BatchSignResult<T extends DocumentType> {
  params: DocumentParamsMap[T];
  success: boolean;
  signature?: DocumentSignatureRecord;
  error?: string;
}

/**
 * The active signature of one document. A document with its own row is named by
 * its id; a report card has none, and is a class, a student and a period.
 */
function activeSignatureOf(scope: SignatureScope) {
  const academicPeriodId = scope.documentRef?.academicPeriodId;
  return and(
    eq(documentSignatures.documentType, scope.documentType),
    eq(documentSignatures.status, 'active'),
    eq(documentSignatures.subSchoolId, scope.subSchoolId),
    scope.documentId ? eq(documentSignatures.documentId, scope.documentId) : undefined,
    scope.classId ? eq(documentSignatures.classId, scope.classId) : undefined,
    !scope.documentId && scope.studentId
      ? eq(documentSignatures.studentId, scope.studentId)
      : undefined,
    academicPeriodId
      ? sql`${documentSignatures.documentRef}->>'academicPeriodId' = ${academicPeriodId}`
      : undefined,
  );
}

export class DocumentSignaturesService {
  async sign<T extends DocumentType>(
    documentType: T,
    params: DocumentParamsMap[T],
    ctx: SignContext,
  ): Promise<DocumentSignatureRecord> {
    const strategy = getSignatureStrategy(documentType);

    if (!strategy.allowedSignerRoles.includes(ctx.signerRole)) {
      throw new AppError('FORBIDDEN', "Vous n'êtes pas autorisé à signer ce document", 403);
    }

    const scope = await strategy.resolveScope(params);
    await assertDocumentsWrittenHere(scope.subSchoolId);
    await strategy.assertReadyToSign(scope);
    const contentHash = await strategy.computeContentHash(scope);

    return db.transaction(async (tx) => {
      await tx
        .update(documentSignatures)
        .set({ status: 'revoked', revokedAt: new Date(), revokedReason: 'Resigned' })
        .where(activeSignatureOf(scope));

      const [signature] = await tx
        .insert(documentSignatures)
        .values({
          documentType,
          documentId: scope.documentId,
          documentRef: scope.documentRef,
          subSchoolId: scope.subSchoolId,
          classId: scope.classId,
          studentId: scope.studentId,
          signedByUserId: ctx.signedByUserId,
          signedByRole: ctx.signerRole,
          contentHash,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        })
        .returning();

      return signature;
    });
  }

  async signBatch<T extends DocumentType>(
    documentType: T,
    batchParams: Partial<DocumentParamsMap[T]>,
    ctx: SignContext,
  ): Promise<BatchSignResult<T>[]> {
    const strategy = getSignatureStrategy(documentType);

    if (!strategy.resolveBatchTargets) {
      throw new AppError(
        'BATCH_NOT_SUPPORTED',
        `La signature en lot n'est pas supportée pour le type "${documentType}"`,
        400,
      );
    }

    const targets = await strategy.resolveBatchTargets(batchParams);
    const results: BatchSignResult<T>[] = [];

    for (const target of targets) {
      try {
        const signature = await this.sign(documentType, target, ctx);
        results.push({ params: target, success: true, signature });
      } catch (err) {
        results.push({
          params: target,
          success: false,
          error: err instanceof Error ? err.message : 'Erreur inconnue',
        });
      }
    }

    return results;
  }

  async getStatus<T extends DocumentType>(documentType: T, params: DocumentParamsMap[T]) {
    const strategy = getSignatureStrategy(documentType);
    const scope = await strategy.resolveScope(params);

    // A report card of a period still open is not official, whatever was signed before.
    const awaitingClosure = strategy.awaitingClosure
      ? await strategy.awaitingClosure(scope)
      : false;
    if (awaitingClosure) return { isSigned: false as const, awaitingClosure: true as const };

    const [signature] = await db.select().from(documentSignatures).where(activeSignatureOf(scope));

    if (!signature) {
      return { isSigned: false as const, awaitingClosure: false as const };
    }

    const currentHash = await strategy.computeContentHash(scope);
    return {
      isSigned: true as const,
      signature,
      isStale: currentHash !== signature.contentHash,
      awaitingClosure: false as const,
    };
  }

  async revoke(id: string, reason: string, subSchoolId: string): Promise<DocumentSignatureRecord> {
    await assertDocumentsWrittenHere(subSchoolId);
    const [existing] = await db
      .select()
      .from(documentSignatures)
      .where(and(eq(documentSignatures.id, id), eq(documentSignatures.subSchoolId, subSchoolId)));
    if (!existing) {
      throw new AppError('NOT_FOUND', 'Signature introuvable', 404);
    }

    const [updated] = await db
      .update(documentSignatures)
      .set({ status: 'revoked', revokedAt: new Date(), revokedReason: reason })
      .where(eq(documentSignatures.id, id))
      .returning();

    return updated;
  }
}
