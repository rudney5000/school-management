import { Router } from 'express';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { validate } from '@/shared/utils/validate';
import { PromotionsController } from './promotions.controller';
import { promoteSchema, rosterQuerySchema } from './promotions.schema';

const router = Router();
const controller = new PromotionsController();

router.use(authenticate, authorize('admin', 'director'));

router.get('/', validate({ query: rosterQuerySchema }), controller.roster);
router.post('/', validate({ body: promoteSchema }), controller.promote);

export { router as promotionsRouter };
