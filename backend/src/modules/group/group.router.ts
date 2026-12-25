import { Router } from 'express';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { validate } from '@/shared/utils/validate';
import { GroupController } from './group.controller';
import { groupExportQuerySchema, groupOverviewQuerySchema } from './group.schema';

const router = Router();
const controller = new GroupController();

/**
 * The administrator of the group reads its campuses side by side. A director sees only their own
 * campus, so the other campuses' figures are not theirs to read.
 */
router.use(authenticate, authorize('admin'));

router.get('/overview', validate({ query: groupOverviewQuerySchema }), controller.overview);
router.get(
  '/overview/export',
  validate({ query: groupExportQuerySchema }),
  controller.overviewExport,
);

export { router as groupRouter };
