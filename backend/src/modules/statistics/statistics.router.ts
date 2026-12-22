import { Router } from 'express';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { validate } from '@/shared/utils/validate';
import { StatisticsController } from './statistics.controller';
import { enrollmentQuerySchema } from './statistics.schema';

const router = Router();
const controller = new StatisticsController();

router.use(authenticate, authorize('admin', 'director'));

router.get('/enrollment', validate({ query: enrollmentQuerySchema }), controller.enrollment);

export { router as statisticsRouter };
