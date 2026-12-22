import { Router } from 'express';
import { validate } from '@/shared/utils/validate';
import { ParentsController } from '@/modules/parents/parents.controller';
import {
  createParentSchema,
  parentParamsSchema,
  subSchoolQuerySchema,
  updateParentSchema,
} from '@/modules/parents/parents.schema';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { cloudOnlyWrites } from '@/middleware/cloud-only';
import { photoBody } from '@/middleware/photo-body';
import { personPhotoHandlers, photoQuerySchema } from '@/modules/accounts/person-photo.controller';

const router = Router();
const controller = new ParentsController();
const photo = personPhotoHandlers('parent');

router.get(
  '/',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'teacher', 'student', 'secretary'),
  validate({
    query: subSchoolQuerySchema,
  }),
  controller.getAll,
);
router.get(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'parent', 'super_admin', 'teacher', 'student', 'secretary'),
  validate({
    params: parentParamsSchema,
    query: subSchoolQuerySchema,
  }),
  controller.getById,
);
router.post(
  '/',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({
    body: createParentSchema,
  }),
  controller.create,
);
router.patch(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({
    params: parentParamsSchema,
    query: subSchoolQuerySchema,
    body: updateParentSchema,
  }),
  controller.update,
);
router.delete(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({
    params: parentParamsSchema,
    query: subSchoolQuerySchema,
  }),
  controller.remove,
);

router.get(
  '/:id/photo',
  authenticate,
  authorize('admin', 'director', 'parent', 'super_admin', 'teacher', 'student', 'secretary'),
  validate({ params: parentParamsSchema, query: photoQuerySchema }),
  photo.get,
);

router.put(
  '/:id/photo',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  cloudOnlyWrites,
  validate({ params: parentParamsSchema, query: photoQuerySchema }),
  photoBody,
  photo.set,
);

router.delete(
  '/:id/photo',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  cloudOnlyWrites,
  validate({ params: parentParamsSchema, query: photoQuerySchema }),
  photo.remove,
);

export { router as parentsRouter };
