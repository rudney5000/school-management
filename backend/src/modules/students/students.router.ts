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
  authorize('admin', 'director', 'teacher', 'parent', 'student', 'super_admin'),
  validate({
    params: studentParamsSchema,
    query: subSchoolQuerySchema,
  }),
  restrictToOwnStudent('id'),
  controller.getById,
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
