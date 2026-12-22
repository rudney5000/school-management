import { Router } from 'express';
import { validate } from '@/shared/utils/validate';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { cloudOnlyWrites } from '@/middleware/cloud-only';
import { photoBody } from '@/middleware/photo-body';
import { ownPhotoHandlers } from '@/modules/accounts/person-photo.controller';
import { AuthController } from './auth.controller';
import {
  changePasswordSchema,
  loginSchema,
  passwordResetCodeSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
} from './auth.schema';

const router = Router();
const controller = new AuthController();
const ownPhoto = ownPhotoHandlers();

// Account creation is an administrative act, never self-service: the role is
// part of the payload, so a public endpoint here hands out admin accounts.
router.post(
  '/register',
  authenticate,
  authorize('super_admin', 'admin', 'director', 'secretary'),
  validate({ body: registerSchema }),
  controller.register,
);
router.post('/login', validate({ body: loginSchema }), controller.login);
// The director gives a one-time code to someone of their school, who then chooses
// their password: the director never knows it (ADR-010 D4).
router.post(
  '/password-reset-codes',
  authenticate,
  authorize('super_admin', 'admin', 'director'),
  validate({ body: passwordResetCodeSchema }),
  controller.resetCode,
);
// Public: the code is the permission, and it dies after a few wrong tries.
router.post('/reset-password', validate({ body: resetPasswordSchema }), controller.resetPassword);
router.post(
  '/change-password',
  authenticate,
  validate({ body: changePasswordSchema }),
  controller.changePassword,
);
router.post('/refresh', validate({ body: refreshSchema }), controller.refresh);
router.get('/me', authenticate, controller.me);
// The photo of whoever is signed in, set by themselves; the cloud keeps it.
router.get('/me/photo', authenticate, ownPhoto.get);
router.put('/me/photo', authenticate, cloudOnlyWrites, photoBody, ownPhoto.set);
router.delete('/me/photo', authenticate, cloudOnlyWrites, ownPhoto.remove);
router.post('/logout', authenticate, controller.logout);

export { router as authRouter };
