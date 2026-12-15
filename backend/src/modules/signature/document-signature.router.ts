import { Router } from 'express';
import { validate } from '@/shared/utils/validate';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import {
  batchSignBulletinSchema,
  bulletinSignSchema,
  bulletinStatusQuerySchema,
  documentSignatureParamsSchema,
  revokeSignatureSchema,
} from '@/modules/signature/document-signature.schema';
import { DocumentSignaturesController } from '@/modules/signature/document-signature.controller';
import { restrictToDocument } from '@/modules/document-pdf/document-access';

const router = Router();
const controller = new DocumentSignaturesController();

router.post(
  '/bulletin',
  authenticate,
  authorize('teacher', 'director', 'admin', 'super_admin'),
  validate({
    body: bulletinSignSchema,
  }),
  restrictToDocument('bulletin'),
  controller.signBulletin,
);

router.post(
  '/bulletin/batch',
  authenticate,
  authorize('director', 'admin', 'super_admin'),
  validate({
    body: batchSignBulletinSchema,
  }),
  controller.signBulletinBatch,
);

router.get(
  '/bulletin/status',
  authenticate,
  authorize('director', 'admin', 'teacher', 'student', 'parent', 'super_admin'),
  validate({
    query: bulletinStatusQuerySchema,
  }),
  restrictToDocument('bulletin'),
  controller.getBulletinStatus,
);

router.patch(
  '/:id/revoke',
  authenticate,
  authorize('director', 'admin', 'super_admin'),
  validate({
    params: documentSignatureParamsSchema,
    body: revokeSignatureSchema,
  }),
  controller.revoke,
);

export { router as documentSignaturesRouter };
