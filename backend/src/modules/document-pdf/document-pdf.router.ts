import { Router } from 'express';
import { validate } from '@/shared/utils/validate';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { DocumentPdfController } from '@/modules/document-pdf/document-pdf.controller';
import { restrictToDocument } from '@/modules/document-pdf/document-access';
import { bulletinPdfQuerySchema } from '@/modules/document-pdf/document-pdf.schema';

const router = Router();
const controller = new DocumentPdfController();

router.get(
  '/bulletin/pdf',
  authenticate,
  authorize('director', 'admin', 'teacher', 'student', 'parent', 'super_admin'),
  validate({ query: bulletinPdfQuerySchema }),
  restrictToDocument('bulletin'),
  controller.getBulletinPdf,
);

export { router as documentPdfRouter };
