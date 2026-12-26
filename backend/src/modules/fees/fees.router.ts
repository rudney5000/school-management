import { Router } from 'express';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { restrictToOwnStudent } from '@/middleware/restrict-to-own-student';
import { FINANCE_COLLECTORS, FINANCE_MANAGERS } from '@/shared/utils/finance-roles';
import { validate } from '@/shared/utils/validate';
import { FeesController } from './fees.controller';
import {
  accountQuerySchema,
  classParamsSchema,
  classQuerySchema,
  collectPaymentSchema,
  createFeeItemSchema,
  itemParamsSchema,
  paymentParamsSchema,
  searchQuerySchema,
  studentParamsSchema,
  updateFeeItemSchema,
} from './fees.schema';

const router = Router();
const controller = new FeesController();

/** Who takes the money and follows the accounts, and who sets the fees. */
const collectors = authorize(...FINANCE_COLLECTORS);
const managers = authorize(...FINANCE_MANAGERS);

router.use(authenticate);

router.get('/search', collectors, validate({ query: searchQuerySchema }), controller.search);
router.get(
  '/classes/:classId',
  collectors,
  validate({ params: classParamsSchema, query: classQuerySchema }),
  controller.classSummary,
);
router.post(
  '/classes/:classId/items',
  managers,
  validate({ params: classParamsSchema, body: createFeeItemSchema }),
  controller.createItem,
);
router.patch(
  '/items/:id',
  managers,
  validate({ params: itemParamsSchema, body: updateFeeItemSchema }),
  controller.updateItem,
);
router.delete(
  '/items/:id',
  managers,
  validate({ params: itemParamsSchema }),
  controller.removeItem,
);

// A parent sees the account of their children, a student their own; staff see any of the campus.
router.get(
  '/students/:studentId',
  authorize(...FINANCE_COLLECTORS, 'parent', 'student'),
  validate({ params: studentParamsSchema, query: accountQuerySchema }),
  restrictToOwnStudent('studentId'),
  controller.studentAccount,
);
router.post(
  '/students/:studentId/payments',
  collectors,
  validate({ params: studentParamsSchema, body: collectPaymentSchema }),
  controller.collect,
);
router.post(
  '/payments/:id/cancel',
  managers,
  validate({ params: paymentParamsSchema }),
  controller.cancelPayment,
);

export { router as feesRouter };
