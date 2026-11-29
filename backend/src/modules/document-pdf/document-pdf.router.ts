import { Router } from 'express';
import { validate } from '@/shared/utils/validate';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { DocumentPdfController } from '@/modules/document-pdf/document-pdf.controller';
import { restrictToDocument } from '@/modules/document-pdf/document-access';
import {
  bulletinPdfQuerySchema,
  enrollmentPdfQuerySchema,
  certificatePdfQuerySchema,
  teacherContractPdfQuerySchema,
  paymentReceiptPdfQuerySchema,
} from '@/modules/document-pdf/document-pdf.schema';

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

router.get(
  '/enrollment/pdf',
  authenticate,
  authorize('director', 'admin', 'student', 'parent', 'super_admin'),
  validate({ query: enrollmentPdfQuerySchema }),
  restrictToDocument('enrollment'),
  controller.getEnrollmentPdf,
);

router.get(
  '/certificate/pdf',
  authenticate,
  authorize('director', 'admin', 'student', 'parent', 'super_admin'),
  validate({ query: certificatePdfQuerySchema }),
  restrictToDocument('certificate'),
  controller.getCertificatePdf,
);

router.get(
  '/teacher-contract/pdf',
  authenticate,
  authorize('director', 'admin', 'super_admin', 'teacher'),
  validate({ query: teacherContractPdfQuerySchema }),
  restrictToDocument('teacher_contract'),
  controller.getTeacherContractPdf,
);

router.get(
  '/payment-receipt/pdf',
  authenticate,
  authorize('admin', 'director', 'worker', 'secretary', 'parent'),
  validate({ query: paymentReceiptPdfQuerySchema }),
  restrictToDocument('payment_receipt'),
  controller.getPaymentReceiptPdf,
);

export { router as documentPdfRouter };
