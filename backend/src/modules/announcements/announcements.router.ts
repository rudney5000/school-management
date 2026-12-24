import { Router } from 'express';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { validate } from '@/shared/utils/validate';
import { AnnouncementsController } from './announcements.controller';
import { announcementParamsSchema, createAnnouncementSchema } from './announcements.schema';

const router = Router();
const controller = new AnnouncementsController();

/** Who writes a notice; a student or a parent only reads. */
const writers = authorize('admin', 'director', 'secretary', 'teacher');

router.use(authenticate);

router.get('/', controller.list);
router.get('/audiences', writers, controller.audiences);
router.post('/', writers, validate({ body: createAnnouncementSchema }), controller.create);
router.delete('/:id', writers, validate({ params: announcementParamsSchema }), controller.remove);

export { router as announcementsRouter };
