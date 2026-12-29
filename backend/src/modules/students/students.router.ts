import { Router } from 'express';
import { validate } from '@/shared/utils/validate';
import { StudentsController } from '@/modules/students/students.controller';
import {
  createStudentSchema,
  importStudentsSchema,
  studentParamsSchema,
  subSchoolQuerySchema,
  updateStudentSchema,
} from '@/modules/students/students.schema';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { cloudOnlyWrites } from '@/middleware/cloud-only';
import { photoBody } from '@/middleware/photo-body';
import { restrictToOwnStudent } from '@/middleware/restrict-to-own-student';

const router = Router();

const controller = new StudentsController();

router.get(
  '/',
  authenticate,
  authorize('admin', 'director', 'teacher', 'student', 'super_admin', 'secretary'),
  validate({
    query: subSchoolQuerySchema,
  }),
  controller.getAll,
);
// The fixed paths come before `/:id`, which would take "unassigned" for an id.
router.get(
  '/unassigned',
  authenticate,
  authorize('admin', 'director', 'super_admin'),
  validate({
    query: subSchoolQuerySchema,
  }),
  controller.getUnassigned,
);

router.get(
  '/me',
  authenticate,
  authorize('student'),
  validate({
    query: subSchoolQuerySchema,
  }),
  controller.getMe,
);

router.get(
  '/:id',
  authenticate,
  // The secretary lists and edits the students: she opens their record too, to set their photo.
  authorize('admin', 'director', 'secretary', 'teacher', 'parent', 'student', 'super_admin'),
  validate({
    params: studentParamsSchema,
    query: subSchoolQuerySchema,
  }),
  restrictToOwnStudent('id'),
  controller.getById,
);

router.get(
  '/:id/photo',
  authenticate,
  authorize('admin', 'director', 'secretary', 'teacher', 'parent', 'student', 'super_admin'),
  validate({ params: studentParamsSchema }),
  restrictToOwnStudent('id'),
  controller.getPhoto,
);
router.put(
  '/:id/photo',
  authenticate,
  cloudOnlyWrites,
  authorize('admin', 'director', 'secretary', 'super_admin'),
  photoBody,
  validate({ params: studentParamsSchema }),
  controller.setPhoto,
);
router.delete(
  '/:id/photo',
  authenticate,
  cloudOnlyWrites,
  authorize('admin', 'director', 'secretary', 'super_admin'),
  validate({ params: studentParamsSchema }),
  controller.removePhoto,
);

router.get(
  '/me/children',
  authenticate,
  authorize('parent'),
  validate({
    query: subSchoolQuerySchema,
  }),
  controller.getMyChildren,
);

// Before `/:id` routes: "import" is not an id.
router.post(
  '/import',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({ body: importStudentsSchema }),
  controller.importList,
);

// Gives a matricule to the students of the campus that have none.
router.post(
  '/matricules',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({ body: subSchoolQuerySchema }),
  controller.assignMatricules,
);

router.post(
  '/',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({
    body: createStudentSchema,
  }),
  controller.create,
);

router.patch(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({
    params: studentParamsSchema,
    query: subSchoolQuerySchema,
    body: updateStudentSchema,
  }),
  controller.update,
);

router.delete(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'super_admin'),
  validate({
    params: studentParamsSchema,
    query: subSchoolQuerySchema,
  }),
  controller.remove,
);

export { router as studentsRouter };
