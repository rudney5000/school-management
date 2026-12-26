import { Router } from 'express';
import { validate } from '@/shared/utils/validate';
import { ClassesController } from '@/modules/classes/classes.controller';
import {
  createClassSchema,
  classParamsSchema,
  subSchoolQuerySchema,
  updateClassSchema,
  classCourseParamsSchema,
  copyClassCoursesSchema,
  setClassCourseSchema,
} from '@/modules/classes/classes.schema';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';

const router = Router();
const controller = new ClassesController();

router.get(
  '/',
  authenticate,
  authorize(
    'admin',
    'director',
    'teacher',
    'super_admin',
    'student',
    'parent',
    'secretary',
    'treasurer',
  ),
  validate({
    query: subSchoolQuerySchema,
  }),
  controller.getAll,
);

// The subjects of a class and their coefficients. Before '/:id', which would answer them.
router.get(
  '/:id/courses',
  authenticate,
  authorize('admin', 'director', 'teacher', 'super_admin', 'secretary'),
  validate({ params: classParamsSchema }),
  controller.courseList,
);
router.post(
  '/:id/courses/copy',
  authenticate,
  // The secretariat writes the subjects, so it also places them in a class.
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({ params: classParamsSchema, body: copyClassCoursesSchema }),
  controller.courseCopy,
);
router.put(
  '/:id/courses/:courseId',
  authenticate,
  // The secretariat writes the subjects, so it also places them in a class.
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({ params: classCourseParamsSchema, body: setClassCourseSchema }),
  controller.courseSet,
);
router.delete(
  '/:id/courses/:courseId',
  authenticate,
  // The secretariat writes the subjects, so it also places them in a class.
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({ params: classCourseParamsSchema }),
  controller.courseRemove,
);

router.get(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'teacher', 'parent', 'student', 'super_admin'),
  validate({
    params: classParamsSchema,
    query: subSchoolQuerySchema,
  }),
  controller.getById,
);
router.post(
  '/',
  authenticate,
  authorize('admin', 'director', 'super_admin'),
  validate({
    body: createClassSchema,
  }),
  controller.create,
);

router.patch(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'super_admin'),
  validate({
    params: classParamsSchema,
    query: subSchoolQuerySchema,
    body: updateClassSchema,
  }),
  controller.update,
);

router.delete(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'super_admin'),
  validate({
    params: classParamsSchema,
    query: subSchoolQuerySchema,
  }),
  controller.remove,
);

export { router as classesRouter };
