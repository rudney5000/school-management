import { Router } from 'express';
import { validate } from '@/shared/utils/validate';
import { TeachersController } from '@/modules/teachers/teachers.controller';
import {
  teacherParamsSchema,
  subSchoolQuerySchema,
  updateTeacherSchema,
  createTeacherWithAssignmentSchema,
  assignTeacherSchema,
  updateAssignmentSchema,
} from '@/modules/teachers/teachers.schema';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { cloudOnlyWrites } from '@/middleware/cloud-only';
import { photoBody } from '@/middleware/photo-body';
import { personPhotoHandlers, photoQuerySchema } from '@/modules/accounts/person-photo.controller';

const router = Router();
const controller = new TeachersController();
const photo = personPhotoHandlers('teacher');

router.get(
  '/',
  authenticate,
  authorize('admin', 'director', 'teacher', 'super_admin', 'student', 'secretary'),
  validate({
    query: subSchoolQuerySchema,
  }),
  controller.getAll,
);

router.get(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'teacher', 'super_admin', 'student', 'secretary'),
  validate({
    params: teacherParamsSchema,
    query: subSchoolQuerySchema,
  }),
  controller.getById,
);

router.get(
  '/:id/dossier-status',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({
    params: teacherParamsSchema,
    query: subSchoolQuerySchema,
  }),
  controller.getDossierStatus,
);

router.post(
  '/',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({
    body: createTeacherWithAssignmentSchema,
  }),
  controller.create,
);

router.patch(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({
    params: teacherParamsSchema,
    query: subSchoolQuerySchema,
    body: updateTeacherSchema,
  }),
  controller.update,
);

router.delete(
  '/:id',
  authenticate,
  authorize('admin'),
  validate({
    params: teacherParamsSchema,
    query: subSchoolQuerySchema,
  }),
  controller.remove,
);

router.post(
  '/:id/assign',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({
    params: teacherParamsSchema,
    body: assignTeacherSchema,
  }),
  controller.assign,
);

router.patch(
  '/:id/assignment',
  authenticate,
  authorize('admin', 'super_admin', 'director', 'secretary'),
  validate({
    params: teacherParamsSchema,
    query: subSchoolQuerySchema,
    body: updateAssignmentSchema,
  }),
  controller.updateAssignment,
);

router.get(
  '/:id/photo',
  authenticate,
  authorize('admin', 'director', 'teacher', 'super_admin', 'student', 'secretary'),
  validate({ params: teacherParamsSchema, query: photoQuerySchema }),
  photo.get,
);

router.put(
  '/:id/photo',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  cloudOnlyWrites,
  validate({ params: teacherParamsSchema, query: photoQuerySchema }),
  photoBody,
  photo.set,
);

router.delete(
  '/:id/photo',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  cloudOnlyWrites,
  validate({ params: teacherParamsSchema, query: photoQuerySchema }),
  photo.remove,
);

export { router as teachersRouter };
