import { assertDocumentsWrittenHere } from '@/lib/sync/direct-edit';
import type { Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import {
  DocumentError,
  getDocumentType,
  ALL_STARTERS,
  listsOf,
  variablesOf,
  type Actor,
  type IssuedDocument,
  type ResultsSummaryPayload,
} from '@school-hub/documents';
import { db } from '@/db';
import { subSchools } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import {
  isAcademicType,
  isFinanceOnly,
  isPrivateType,
  mayReadAcademic,
  mayReadPrivate,
} from './private-documents';
import {
  assertSubSchoolAllowed,
  resolveSchoolId,
} from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import { getDocuments } from './documents.module';
import { AssetsService } from './assets.service';
import { withAccounts } from './document-accounts';
import { signerOf, signsByDelegation } from './document-signer';
import { studentPrefill } from './student-prefill';
import { resultsSummarySheet } from './results-summary-sheet';
import { FreeDocumentCollector } from './collectors/free.collector';
import { schoolIdentity } from './collectors/school-identity';
import { FamilyDocumentsService } from './family-documents.service';
import { DocumentRequestsService } from '@/modules/document-requests/document-requests.service';
import type { z } from 'zod';
import type {
  activateSchema,
  assetKindQuerySchema,
  uploadAssetQuerySchema,
  createFolderSchema,
  createPolicySchema,
  listOutboxQuerySchema,
  savePolicyDraftSchema,
  moveFolderSchema,
  moveTemplateSchema,
  renameSchema,
  createTemplateSchema,
  delegationSchema,
  issueSchema,
  previewIssueSchema,
  listIssuedQuerySchema,
  previewSchema,
  publishSchema,
  revokeSchema,
  saveDraftSchema,
} from './documents.schema';

/** super_admin is the platform team: it reaches every school. */
function actorOf(req: Request): Actor {
  const user = req.user!;
  return {
    userId: user.id,
    schoolId: user.role === 'super_admin' ? null : user.schoolId,
    role: user.role,
  };
}

function sendPdf(res: Response, pdf: Uint8Array, filename: string, inline = false) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${filename.replace(/[^\w.-]/g, '_')}"`,
  );
  res.send(Buffer.from(pdf));
}

/** The sub-school a request acts on, checked against the token. */
async function subSchoolOf(req: Request, requested: string | undefined) {
  const subSchoolId = requested ?? req.user!.subSchoolId;
  if (!subSchoolId) throw new AppError('BAD_REQUEST', 'subSchoolId is required', 400);
  await assertSubSchoolAllowed(req, subSchoolId);
  const [row] = await db
    .select({ id: subSchools.id, schoolId: subSchools.schoolId, code: subSchools.code })
    .from(subSchools)
    .where(eq(subSchools.id, subSchoolId));
  if (!row) throw new AppError('FORBIDDEN', 'Accès refusé à cette sous-école', 403);
  return row;
}

/**
 * The sample a template preview prints, under the name, city and country of the
 * campus of whoever asks. An account tied to none keeps the sample school.
 */
async function sampleOfOwnSchool(req: Request, documentType: string) {
  const { sample } = getDocumentType(documentType);
  const own = req.user!.subSchoolId;
  const school = own ? await schoolIdentity(own) : undefined;
  if (!school) return sample;
  const payload = sample as { school: object };
  return { ...payload, school: { ...payload.school, ...school } };
}

/**
 * The group a request acts on. `?subSchoolId=` names it through one of its
 * sub-schools (checked against the token), so super_admin needs no ?schoolId=.
 */
async function schoolOf(req: Request): Promise<string> {
  const requested = (req.query as { subSchoolId?: unknown }).subSchoolId;
  if (typeof requested === 'string' && requested) {
    return (await subSchoolOf(req, requested)).schoolId;
  }
  return resolveSchoolId(req);
}

/**
 * The package isolates schools; a user whose token names one sub-school is
 * further confined to it, like everywhere else in the app.
 */
async function ownDocument(req: Request, id: string): Promise<IssuedDocument> {
  const doc = await getDocuments().issuing.find(actorOf(req), id);
  const own = req.user!.subSchoolId;
  if (own && req.user!.role !== 'super_admin' && doc.subSchoolId !== own) {
    throw new DocumentError('NOT_FOUND', `Document ${id} not found`);
  }
  // A pay is private: for the others the document is not there.
  if (isPrivateType(doc.documentType) && !mayReadPrivate(req.user!.role)) {
    throw new DocumentError('NOT_FOUND', `Document ${id} not found`);
  }
  // A statement of the results of whole classes is the direction's: for the others it is not there.
  if (isAcademicType(doc.documentType) && !mayReadAcademic(req.user!.role)) {
    throw new DocumentError('NOT_FOUND', `Document ${id} not found`);
  }
  // The treasurer works on the documents of the money only: the others are not there for them.
  if (isFinanceOnly(req.user!.role) && !isPrivateType(doc.documentType)) {
    throw new DocumentError('NOT_FOUND', `Document ${id} not found`);
  }
  return doc;
}

/** Refuses a type that carries a pay to those who do not run the payroll. */
function assertMayUseType(req: Request, type: string): void {
  if (isPrivateType(type) && !mayReadPrivate(req.user!.role)) {
    throw new AppError('FORBIDDEN', 'Ce document est réservé à la direction', 403);
  }
  if (isAcademicType(type) && !mayReadAcademic(req.user!.role)) {
    throw new AppError('FORBIDDEN', 'Ce document est réservé à la direction', 403);
  }
  if (isFinanceOnly(req.user!.role) && !isPrivateType(type)) {
    throw new AppError('FORBIDDEN', 'Ce profil ne traite que les documents financiers', 403);
  }
}

/** The one document that carries a pay, and the only one the treasurer works on. */
const PAYSLIP_TYPE = 'payslip' as const;

const familyDocuments = new FamilyDocumentsService();
const documentRequests = new DocumentRequestsService();

const withAccount = async (document: IssuedDocument) => (await withAccounts([document]))[0]!;

/**
 * A delegate who changes what a template prints loses the right to sign it,
 * until the head of the school allows the new content.
 */
async function withdrawDelegationAfterChange(req: Request, templateId: string): Promise<void> {
  if (!signsByDelegation(req.user!.role)) return;
  const { templates } = getDocuments();
  const template = await templates.find(actorOf(req), templateId);
  if (template.delegable) await templates.setDelegable(actorOf(req), templateId, false);
}

export class DocumentsController {
  /** The documents of the signed-in student, or of the parent's children. */
  listMine = asyncHandler(async (req, res) => {
    respond(res, await familyDocuments.list(req.user!.id));
  });

  downloadMine = asyncHandler(async (req, res) => {
    const { document, pdf } = await familyDocuments.download(req.user!.id, req.params.id!);
    sendPdf(res, pdf, `${document.number}.pdf`);
  });

  /** What a document issued now would print besides its fields and its number. */
  context = asyncHandler(async (req, res) => {
    const { subSchoolId } = req.query as { subSchoolId?: string };
    const subSchool = await subSchoolOf(req, subSchoolId);
    const { school } = await new FreeDocumentCollector().collect({}, { subSchoolId: subSchool.id });
    const signer = await signerOf(req.user!);
    respond(res, { school, document: { signerTitle: signer.title, signerName: signer.name } });
  });

  prefill = asyncHandler(async (req, res) => {
    const { subSchoolId } = req.query as { subSchoolId?: string };
    const subSchool = await subSchoolOf(req, subSchoolId);
    respond(res, { fields: await studentPrefill(subSchool.id, req.params.id!) });
  });

  /** One starter with its layout, for the editor to apply to the template being worked on. */
  getStarter = asyncHandler(async (req, res) => {
    const starter = ALL_STARTERS.find((s) => s.key === req.params.key);
    if (!starter) throw new AppError('NOT_FOUND', 'Modèle de départ introuvable', 404);
    const { key, name, documentType, layout } = starter;
    respond(res, { key, name, documentType, layout });
  });

  listStarters = asyncHandler(async (_req, res) => {
    respond(
      res,
      ALL_STARTERS.map(({ key, name, documentType }) => ({ key, name, documentType })),
    );
  });

  /** What a template of this type may contain: its variables and its blocks. */
  describeType = asyncHandler(async (req, res) => {
    const type = getDocumentType(req.params.type!);
    respond(res, {
      key: type.key,
      variables: variablesOf(type),
      // The lists a table can be built on, with the values of their rows.
      lists: listsOf(type),
      blocks: type.blocks,
      requiredBlocks: type.requiredBlocks,
      sample: type.sample,
    });
  });

  private readonly assets = new AssetsService();

  listAssets = asyncHandler(async (req, res) => {
    const query = req.query as z.infer<typeof assetKindQuerySchema>;
    respond(res, await this.assets.list(await schoolOf(req), query.kind));
  });

  /** The body is the picture itself, as PNG, JPEG or WebP. */
  uploadAsset = asyncHandler(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new AppError('BAD_REQUEST', 'Envoyez une image PNG, JPEG ou WebP', 415);
    }
    const query = req.query as z.infer<typeof uploadAssetQuerySchema>;
    const asset = await this.assets.upload(await schoolOf(req), req.user!.id, query.kind, req.body);
    respond(res, asset, 201);
  });

  assetContent = asyncHandler(async (req, res) => {
    const file = await this.assets.read(await schoolOf(req), req.params.id);
    res.set({ 'Content-Type': file.mime, 'Cache-Control': 'private, max-age=300' });
    res.send(Buffer.from(file.data));
  });

  removeAsset = asyncHandler(async (req, res) => {
    await this.assets.remove(await schoolOf(req), req.params.id);
    res.status(204).send();
  });

  listTemplates = asyncHandler(async (req, res) => {
    respond(res, await getDocuments().templates.list(actorOf(req), await schoolOf(req)));
  });

  createTemplate = asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof createTemplateSchema>;
    const schoolId = await schoolOf(req);
    const subSchoolId = body.subSchoolId ?? null;
    if (subSchoolId) {
      const subSchool = await subSchoolOf(req, subSchoolId);
      if (subSchool.schoolId !== schoolId) {
        throw new AppError('FORBIDDEN', 'Accès refusé à cette sous-école', 403);
      }
    }
    const starter = ALL_STARTERS.find((s) => s.key === body.starter);
    if (starter && starter.documentType !== body.documentType) {
      throw new AppError('BAD_REQUEST', `${starter.key} is a ${starter.documentType} design`, 400);
    }
    const template = await getDocuments().templates.create(actorOf(req), {
      scope: { schoolId, subSchoolId },
      documentType: body.documentType,
      name: body.name,
      layout: (starter?.layout ?? body.layout) as never,
      folderId: body.folderId ?? null,
    });
    respond(res, template, 201);
  });

  /** The template page: folders and live templates of the school. */
  library = asyncHandler(async (req, res) => {
    respond(res, await getDocuments().templates.library(actorOf(req), await schoolOf(req)));
  });

  createFolder = asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof createFolderSchema>;
    const folder = await getDocuments().templates.createFolder(actorOf(req), {
      schoolId: await schoolOf(req),
      parentId: body.parentId,
      name: body.name,
    });
    respond(res, folder, 201);
  });

  renameFolder = asyncHandler(async (req, res) => {
    const { name } = req.body as z.infer<typeof renameSchema>;
    await getDocuments().templates.renameFolder(actorOf(req), req.params.id!, name);
    res.status(204).end();
  });

  moveFolder = asyncHandler(async (req, res) => {
    const { parentId, index } = req.body as z.infer<typeof moveFolderSchema>;
    await getDocuments().templates.moveFolder(actorOf(req), req.params.id!, parentId, index);
    res.status(204).end();
  });

  deleteFolder = asyncHandler(async (req, res) => {
    await getDocuments().templates.deleteFolder(actorOf(req), req.params.id!);
    res.status(204).end();
  });

  renameTemplate = asyncHandler(async (req, res) => {
    const { name } = req.body as z.infer<typeof renameSchema>;
    await getDocuments().templates.renameTemplate(actorOf(req), req.params.id!, name);
    respond(res, await getDocuments().templates.find(actorOf(req), req.params.id!));
  });

  moveTemplate = asyncHandler(async (req, res) => {
    const { folderId, index } = req.body as z.infer<typeof moveTemplateSchema>;
    await getDocuments().templates.moveTemplate(actorOf(req), req.params.id!, folderId, index);
    res.status(204).end();
  });

  duplicateTemplate = asyncHandler(async (req, res) => {
    const { name } = req.body as z.infer<typeof renameSchema>;
    respond(res, await getDocuments().templates.duplicate(actorOf(req), req.params.id!, name), 201);
  });

  /** Deleted when never published, archived otherwise. */
  removeTemplate = asyncHandler(async (req, res) => {
    respond(res, { result: await getDocuments().templates.remove(actorOf(req), req.params.id!) });
  });

  getTemplate = asyncHandler(async (req, res) => {
    respond(res, await getDocuments().templates.find(actorOf(req), req.params.id!));
  });

  listVersions = asyncHandler(async (req, res) => {
    respond(res, await getDocuments().templates.versions(actorOf(req), req.params.id!));
  });

  saveDraft = asyncHandler(async (req, res) => {
    const { layout } = req.body as z.infer<typeof saveDraftSchema>;
    await getDocuments().templates.saveDraft(actorOf(req), req.params.id!, layout as never);
    respond(res, await getDocuments().templates.find(actorOf(req), req.params.id!));
  });

  preview = asyncHandler(async (req, res) => {
    const { version, layout } = req.body as z.infer<typeof previewSchema>;
    const actor = actorOf(req);
    const templates = getDocuments().templates;
    const template = await templates.find(actor, req.params.id!);
    const pdf = await templates.preview(actor, template.id, {
      version,
      layout,
      payload: await sampleOfOwnSchool(req, template.documentType),
      // The logo of the campus of whoever looks at it.
      subSchoolId: req.user!.subSchoolId ?? undefined,
    });
    sendPdf(res, pdf, 'apercu.pdf', true);
  });

  publish = asyncHandler(async (req, res) => {
    const { note } = req.body as z.infer<typeof publishSchema>;
    const version = await getDocuments().templates.publish(
      actorOf(req),
      req.params.id!,
      note ?? null,
    );
    await withdrawDelegationAfterChange(req, req.params.id!);
    respond(res, version, 201);
  });

  activate = asyncHandler(async (req, res) => {
    const { version } = req.body as z.infer<typeof activateSchema>;
    await getDocuments().templates.activate(actorOf(req), req.params.id!, version);
    await withdrawDelegationAfterChange(req, req.params.id!);
    respond(res, await getDocuments().templates.find(actorOf(req), req.params.id!));
  });

  setDelegation = asyncHandler(async (req, res) => {
    const { delegable } = req.body as z.infer<typeof delegationSchema>;
    await getDocuments().templates.setDelegable(actorOf(req), req.params.id!, delegable);
    respond(res, await getDocuments().templates.find(actorOf(req), req.params.id!));
  });

  archive = asyncHandler(async (req, res) => {
    await getDocuments().templates.archive(actorOf(req), req.params.id!);
    respond(res, await getDocuments().templates.find(actorOf(req), req.params.id!));
  });

  issue = asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof issueSchema>;
    assertMayUseType(req, body.type);
    const subSchool = await subSchoolOf(req, body.subSchoolId);
    await assertDocumentsWrittenHere(subSchool.id);
    const signer = await signerOf(req.user!);
    const issue = () =>
      getDocuments().issuing.issue({
        type: body.type,
        scope: {
          schoolId: subSchool.schoolId,
          subSchoolId: subSchool.id,
          subSchoolCode: subSchool.code,
        },
        params: body.params,
        actor: actorOf(req),
        locale: body.locale,
        replaces: body.replaces,
        templateId: body.templateId,
        fields: body.fields,
        signer,
        byDelegation: signsByDelegation(req.user!.role),
      });
    const doc = body.requestId
      ? await documentRequests.answer(
          req.user!.id,
          body.requestId,
          {
            subSchoolId: subSchool.id,
            type: body.type,
            templateId: body.templateId,
            params: body.params,
          },
          issue,
        )
      : await issue();
    respond(res, await withAccount(doc), 201);
  });

  /** The document as it would print now, with its real data: no number, no issue. */
  previewIssue = asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof previewIssueSchema>;
    assertMayUseType(req, body.type);
    const subSchool = await subSchoolOf(req, body.subSchoolId);
    const signer = await signerOf(req.user!);
    const pdf = await getDocuments().issuing.preview({
      type: body.type,
      scope: { schoolId: subSchool.schoolId, subSchoolId: subSchool.id },
      params: body.params,
      actor: actorOf(req),
      locale: body.locale,
      templateId: body.templateId,
      fields: body.fields,
      signer,
    });
    sendPdf(res, pdf, `apercu-${body.type}.pdf`, true);
  });

  listIssued = asyncHandler(async (req, res) => {
    const query = req.query as unknown as z.infer<typeof listIssuedQuerySchema>;
    if (query.documentType) assertMayUseType(req, query.documentType);
    // Asked without a type, the treasurer is given the pay slips: asked for them, not filtered
    // after a limit that bulletins would have used up.
    const documentType =
      query.documentType ?? (isFinanceOnly(req.user!.role) ? PAYSLIP_TYPE : undefined);
    const requested = query.subSchoolId ?? req.user!.subSchoolId;
    // A sub-school names its group: super_admin needs no ?schoolId= then.
    const subSchool = requested ? await subSchoolOf(req, requested) : null;
    const schoolId = subSchool?.schoolId ?? resolveSchoolId(req);
    const subSchoolId = subSchool?.id;
    const docs = await getDocuments().issuing.list(actorOf(req), schoolId, {
      subSchoolId,
      documentType,
      subjectId: query.subjectId,
      subjectIds: query.subjectIds,
      limit: query.limit,
    });
    const readable = docs.filter(
      (doc) =>
        (!isPrivateType(doc.documentType) || mayReadPrivate(req.user!.role)) &&
        (!isAcademicType(doc.documentType) || mayReadAcademic(req.user!.role)),
    );
    respond(res, await withAccounts(readable));
  });

  getIssued = asyncHandler(async (req, res) => {
    respond(res, await withAccount(await ownDocument(req, req.params.id!)));
  });

  download = asyncHandler(async (req, res) => {
    const doc = await ownDocument(req, req.params.id!);
    const { pdf } = await getDocuments().issuing.download(actorOf(req), doc.id);
    sendPdf(res, pdf, `${doc.number}.pdf`);
  });

  /** The figures of a results summary as a spreadsheet, from what was issued. */
  downloadSheet = asyncHandler(async (req, res) => {
    const doc = await ownDocument(req, req.params.id!);
    if (doc.documentType !== 'results_summary' || !doc.payload) {
      throw new AppError('BAD_REQUEST', 'Ce document n’a pas de version tableur', 400);
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${doc.number.replace(/[^\w.-]/g, '_')}.csv"`,
    );
    res.send(resultsSummarySheet(doc.payload as ResultsSummaryPayload));
  });

  revoke = asyncHandler(async (req, res) => {
    const { reason } = req.body as z.infer<typeof revokeSchema>;
    const doc = await ownDocument(req, req.params.id!);
    await assertDocumentsWrittenHere(doc.subSchoolId);
    const revoked = await getDocuments().issuing.revoke(actorOf(req), doc.id, reason);
    respond(res, await withAccount(revoked));
  });

  /** The catalogue a policy picks from, with what this deployment implements. */
  listPolicyFunctions = asyncHandler(async (_req, res) => {
    respond(res, getDocuments().policies.functions());
  });

  listPolicies = asyncHandler(async (req, res) => {
    respond(res, await getDocuments().policies.list(actorOf(req), await schoolOf(req)));
  });

  createPolicy = asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof createPolicySchema>;
    const schoolId = await schoolOf(req);
    const subSchoolId = body.subSchoolId ?? null;
    if (subSchoolId) {
      const subSchool = await subSchoolOf(req, subSchoolId);
      if (subSchool.schoolId !== schoolId) {
        throw new AppError('FORBIDDEN', 'Accès refusé à cette sous-école', 403);
      }
    }
    const policy = await getDocuments().policies.create(actorOf(req), {
      scope: { schoolId, subSchoolId },
      documentType: body.documentType,
      steps: body.steps,
    });
    respond(res, policy, 201);
  });

  getPolicy = asyncHandler(async (req, res) => {
    respond(res, await getDocuments().policies.find(actorOf(req), req.params.id!));
  });

  listPolicyVersions = asyncHandler(async (req, res) => {
    respond(res, await getDocuments().policies.versions(actorOf(req), req.params.id!));
  });

  savePolicyDraft = asyncHandler(async (req, res) => {
    const { steps } = req.body as z.infer<typeof savePolicyDraftSchema>;
    await getDocuments().policies.saveDraft(actorOf(req), req.params.id!, steps);
    respond(res, await getDocuments().policies.find(actorOf(req), req.params.id!));
  });

  publishPolicy = asyncHandler(async (req, res) => {
    const { note } = req.body as z.infer<typeof publishSchema>;
    respond(
      res,
      await getDocuments().policies.publish(actorOf(req), req.params.id!, note ?? null),
      201,
    );
  });

  activatePolicy = asyncHandler(async (req, res) => {
    const { version } = req.body as z.infer<typeof activateSchema>;
    await getDocuments().policies.activate(actorOf(req), req.params.id!, version);
    respond(res, await getDocuments().policies.find(actorOf(req), req.params.id!));
  });

  archivePolicy = asyncHandler(async (req, res) => {
    await getDocuments().policies.archive(actorOf(req), req.params.id!);
    respond(res, await getDocuments().policies.find(actorOf(req), req.params.id!));
  });

  /** The after… actions of the school's documents; ?status=failed for the ones to look at. */
  listOutbox = asyncHandler(async (req, res) => {
    const query = req.query as unknown as z.infer<typeof listOutboxQuerySchema>;
    const entries = await getDocuments().outbox.list(actorOf(req), await schoolOf(req), {
      status: query.status,
      issuedDocumentId: query.issuedDocumentId,
      limit: query.limit,
    });
    respond(res, entries);
  });

  retryOutbox = asyncHandler(async (req, res) => {
    respond(res, await getDocuments().outbox.retry(actorOf(req), req.params.id!));
  });

  /** Public: what the QR code opens. No grades, no amounts. */
  verify = asyncHandler(async (req, res) => {
    respond(res, await getDocuments().issuing.verify(req.params.id!));
  });
}
