import express, { Router, type RequestHandler } from 'express';
import { validate } from '@/shared/utils/validate';
import { SubSchoolsController } from '@/modules/sub-schools/sub-schools.controller';
import {
  createSubSchoolSchema,
  subSchoolParamsSchema,
  schoolQuerySchema,
  setThemeSchema,
  updateSubSchoolSchema,
} from '@/modules/sub-schools/sub-schools.schema';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { cloudOnlyWrites } from '@/middleware/cloud-only';
import { AppError } from '@/shared/errors/app-error';

const router = Router();

const LOGO_MAX_UPLOAD = '2mb';
const readPicture = express.raw({
  type: ['image/png', 'image/jpeg', 'image/webp'],
  limit: LOGO_MAX_UPLOAD,
});
/** The picture as the body, and a picture too big said in the API's own words. */
const logoBody: RequestHandler = (req, res, next) =>
  readPicture(req, res, (error?: unknown) => {
    if ((error as { type?: string } | undefined)?.type === 'entity.too.large') {
      next(new AppError('BAD_REQUEST', 'Le logo ne doit pas dépasser 2 Mo', 413));
      return;
    }
    next(error);
  });
const controller = new SubSchoolsController();

router.get(
  '/',
  authenticate,
  authorize(
    'super_admin',
    'admin',
    'director',
    'worker',
    'secretary',
    'treasurer',
    'teacher',
    'student',
    'parent',
  ),
  validate({
    query: schoolQuerySchema,
  }),
  controller.getAll,
);
router.get(
  '/:id',
  authenticate,
  authorize(
    'super_admin',
    'admin',
    'director',
    'worker',
    'secretary',
    'treasurer',
    'teacher',
    'student',
    'parent',
  ),
  validate({
    params: subSchoolParamsSchema,
    query: schoolQuerySchema,
  }),
  controller.getById,
);
router.post(
  '/',
  authenticate,
  authorize('super_admin', 'admin'),
  validate({
    body: createSubSchoolSchema,
  }),
  controller.create,
);
router.patch(
  '/:id',
  authenticate,
  authorize('super_admin', 'admin'),
  validate({
    params: subSchoolParamsSchema,
    query: schoolQuerySchema,
    body: updateSubSchoolSchema,
  }),
  controller.update,
);
router.put(
  '/:id/theme',
  authenticate,
  // The colour is written in the cloud and received by the school's server.
  cloudOnlyWrites,
  authorize('super_admin', 'admin', 'director'),
  validate({
    params: subSchoolParamsSchema,
    body: setThemeSchema,
  }),
  controller.setTheme,
);
// Public: an <img> cannot send a token, and the logo is as open as the name of the school.
router.get('/:id/logo', validate({ params: subSchoolParamsSchema }), controller.getLogo);
router.put(
  '/:id/logo',
  authenticate,
  cloudOnlyWrites,
  authorize('super_admin', 'admin', 'director'),
  logoBody,
  validate({ params: subSchoolParamsSchema }),
  controller.setLogo,
);
router.delete(
  '/:id/logo',
  authenticate,
  cloudOnlyWrites,
  authorize('super_admin', 'admin', 'director'),
  validate({ params: subSchoolParamsSchema }),
  controller.removeLogo,
);
router.delete(
  '/:id',
  authenticate,
  authorize('super_admin', 'admin'),
  validate({
    params: subSchoolParamsSchema,
    query: schoolQuerySchema,
  }),
  controller.remove,
);

export { router as subSchoolsRouter };
