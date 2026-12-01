import { Router } from 'express';
import { validate } from '@/shared/utils/validate';
import { subSchoolQuerySchema } from '@/modules/students/students.schema';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { AcademicPeriodsController } from '@/modules/academic-periods/academic-periods.controller';
import {
  academicPeriodsParamsSchema,
  closePeriodSchema,
  createAcademicPeriodSchema,
  reopenPeriodSchema,
  updateAcademicPeriodSchema,
} from '@/modules/academic-periods/academic-periods.schema';

const router = Router({ mergeParams: true });
const controller = new AcademicPeriodsController();

router.get(
  '/',
  authenticate,
  authorize('admin', 'director', 'teacher', 'student', 'super_admin', 'secretary'),
  validate({ query: subSchoolQuerySchema }),
  controller.getAll,
);

// Closing and reopening a period of grades (ADR-010 D5): the head of the school
// or its administration, never automatically.
router.get(
  '/events',
  authenticate,
  authorize('admin', 'director', 'super_admin'),
  validate({ query: subSchoolQuerySchema }),
  controller.events,
);

router.post(
  '/:id/close',
  authenticate,
  authorize('admin', 'director', 'super_admin'),
  validate({
    params: academicPeriodsParamsSchema,
    query: subSchoolQuerySchema,
    body: closePeriodSchema,
  }),
  controller.close,
);

router.post(
  '/:id/reopen',
  authenticate,
  authorize('admin', 'director', 'super_admin'),
  validate({
    params: academicPeriodsParamsSchema,
    query: subSchoolQuerySchema,
    body: reopenPeriodSchema,
  }),
  controller.reopen,
);

router.get(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'teacher', 'parent', 'student', 'super_admin'),
  validate({
    params: academicPeriodsParamsSchema,
    query: subSchoolQuerySchema,
  }),
  controller.getById,
);

router.post(
  '/',
  authenticate,
  authorize('admin', 'director', 'super_admin'),
  validate({ body: createAcademicPeriodSchema }),
  controller.create,
);

router.patch(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'super_admin'),
  validate({
    params: academicPeriodsParamsSchema,
    query: subSchoolQuerySchema,
    body: updateAcademicPeriodSchema,
  }),
  controller.update,
);

router.delete(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'super_admin'),
  validate({
    params: academicPeriodsParamsSchema,
    query: subSchoolQuerySchema,
  }),
  controller.remove,
);

export { router as academicPeriodsRouter };
