import express, { Router, type RequestHandler } from 'express';
import { AppError } from '@/shared/errors/app-error';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { cloudOnlyWrites } from '@/middleware/cloud-only';
import { validate } from '@/shared/utils/validate';
import { DocumentsController } from './documents.controller';
import {
  activateSchema,
  assetKindQuerySchema,
  uploadAssetQuerySchema,
  createFolderSchema,
  createPolicySchema,
  listOutboxQuerySchema,
  savePolicyDraftSchema,
  createTemplateSchema,
  delegationSchema,
  moveFolderSchema,
  moveTemplateSchema,
  renameSchema,
  idParamsSchema,
  starterParamsSchema,
  issueSchema,
  previewIssueSchema,
  listIssuedQuerySchema,
  previewSchema,
  publishSchema,
  revokeSchema,
  saveDraftSchema,
  typeParamsSchema,
} from './documents.schema';

const router = Router();

const readPicture = express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '10mb' });
/** The picture as the body, and one too big said in the API's own words. */
const pictureBody: RequestHandler = (req, res, next) =>
  readPicture(req, res, (error?: unknown) => {
    if ((error as { type?: string } | undefined)?.type === 'entity.too.large') {
      next(new AppError('BAD_REQUEST', "L'image ne doit pas dépasser 10 Mo", 413));
      return;
    }
    next(error);
  });
const controller = new DocumentsController();

/** Who designs templates and revokes documents. */
const manage = authorize('super_admin', 'director', 'secretary');
/** Who sees templates, issues and downloads documents. */
const staff = authorize('super_admin', 'director', 'secretary', 'admin');
/**
 * Staff plus the treasurer, for the routes a pay slip goes through. The controller keeps the
 * treasurer on the documents of the money: for any other type they answer "not found".
 */
const staffOrTreasurer = authorize('super_admin', 'director', 'secretary', 'admin', 'treasurer');
const manageOrTreasurer = authorize('super_admin', 'director', 'secretary', 'treasurer');
const byId = validate({ params: idParamsSchema });

// Public: the QR code printed on every document opens this.
router.get('/verify/:id', byId, controller.verify);

router.use(authenticate);

// Designed in the cloud, received by the school (ADR-011): never changed here.
router.use(['/folders', '/templates', '/policies', '/assets'], cloudOnlyWrites);

/** Students and parents only ever reach their own documents, through these two routes. */
const family = authorize('student', 'parent');
router.get('/mine', family, controller.listMine);
router.get('/mine/:id/pdf', family, byId, controller.downloadMine);

router.get('/starters', staff, controller.listStarters);
router.get(
  '/starters/:key',
  staff,
  validate({ params: starterParamsSchema }),
  controller.getStarter,
);
// The school and the signer, shown while the document is being filled.
router.get('/context', staffOrTreasurer, controller.context);
// What the student record can fill in a document's fields.
router.get('/prefill/:id', staff, byId, controller.prefill);
router.get('/types/:type', staff, validate({ params: typeParamsSchema }), controller.describeType);
router.post(
  '/preview',
  staffOrTreasurer,
  validate({ body: previewIssueSchema }),
  controller.previewIssue,
);

// The school's images (stamp, signature, logo), used by the template editor.
router.get('/assets', manage, validate({ query: assetKindQuerySchema }), controller.listAssets);
router.post(
  '/assets',
  manage,
  validate({ query: uploadAssetQuerySchema }),
  pictureBody,
  controller.uploadAsset,
);
router.get('/assets/:id/content', manage, byId, controller.assetContent);
router.delete('/assets/:id', manage, byId, controller.removeAsset);

router.get('/templates', staff, controller.listTemplates);
// Before /templates/:id, so "library" is not read as an id.
router.get('/templates/library', staff, controller.library);

router.post('/folders', manage, validate({ body: createFolderSchema }), controller.createFolder);
router.patch(
  '/folders/:id',
  manage,
  byId,
  validate({ body: renameSchema }),
  controller.renameFolder,
);
router.post(
  '/folders/:id/move',
  manage,
  byId,
  validate({ body: moveFolderSchema }),
  controller.moveFolder,
);
router.delete('/folders/:id', manage, byId, controller.deleteFolder);

router.patch(
  '/templates/:id',
  manage,
  byId,
  validate({ body: renameSchema }),
  controller.renameTemplate,
);
router.post(
  '/templates/:id/move',
  manage,
  byId,
  validate({ body: moveTemplateSchema }),
  controller.moveTemplate,
);
router.post(
  '/templates/:id/duplicate',
  manage,
  byId,
  validate({ body: renameSchema }),
  controller.duplicateTemplate,
);
router.delete('/templates/:id', manage, byId, controller.removeTemplate);
router.post(
  '/templates',
  manage,
  validate({ body: createTemplateSchema }),
  controller.createTemplate,
);
router.get('/templates/:id', staff, byId, controller.getTemplate);
router.get('/templates/:id/versions', staff, byId, controller.listVersions);
router.put(
  '/templates/:id/draft',
  manage,
  byId,
  validate({ body: saveDraftSchema }),
  controller.saveDraft,
);
router.post(
  '/templates/:id/preview',
  staff,
  byId,
  validate({ body: previewSchema }),
  controller.preview,
);
router.post(
  '/templates/:id/publish',
  manage,
  byId,
  validate({ body: publishSchema }),
  controller.publish,
);
router.post(
  '/templates/:id/activate',
  manage,
  byId,
  validate({ body: activateSchema }),
  controller.activate,
);
router.post('/templates/:id/archive', manage, byId, controller.archive);
// The head of the school alone decides what others may sign for them.
router.post(
  '/templates/:id/delegation',
  authorize('super_admin', 'director'),
  byId,
  validate({ body: delegationSchema }),
  controller.setDelegation,
);

router.post('/issued', staffOrTreasurer, validate({ body: issueSchema }), controller.issue);
router.get(
  '/issued',
  staffOrTreasurer,
  validate({ query: listIssuedQuerySchema }),
  controller.listIssued,
);
router.get('/issued/:id', staffOrTreasurer, byId, controller.getIssued);
router.get('/issued/:id/pdf', staffOrTreasurer, byId, controller.download);
router.get('/issued/:id/csv', staffOrTreasurer, byId, controller.downloadSheet);
router.post(
  '/issued/:id/revoke',
  manageOrTreasurer,
  byId,
  validate({ body: revokeSchema }),
  controller.revoke,
);

// Policies and their actions: what a school allows, refuses and does after an issue.
router.get('/policy-functions', manage, controller.listPolicyFunctions);
router.get('/policies', manage, controller.listPolicies);
router.post('/policies', manage, validate({ body: createPolicySchema }), controller.createPolicy);
router.get('/policies/:id', manage, byId, controller.getPolicy);
router.get('/policies/:id/versions', manage, byId, controller.listPolicyVersions);
router.put(
  '/policies/:id/draft',
  manage,
  byId,
  validate({ body: savePolicyDraftSchema }),
  controller.savePolicyDraft,
);
router.post(
  '/policies/:id/publish',
  manage,
  byId,
  validate({ body: publishSchema }),
  controller.publishPolicy,
);
router.post(
  '/policies/:id/activate',
  manage,
  byId,
  validate({ body: activateSchema }),
  controller.activatePolicy,
);
router.post('/policies/:id/archive', manage, byId, controller.archivePolicy);

router.get('/outbox', manage, validate({ query: listOutboxQuerySchema }), controller.listOutbox);
router.post('/outbox/:id/retry', manage, byId, controller.retryOutbox);

export { router as documentsRouter };
