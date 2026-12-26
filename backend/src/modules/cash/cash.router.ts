import { Router } from 'express';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { validate } from '@/shared/utils/validate';
import { CashController } from './cash.controller';
import {
  createExpenseSchema,
  expenseParamsSchema,
  expenseQuerySchema,
  journalExportQuerySchema,
  journalQuerySchema,
  voidExpenseSchema,
} from './cash.schema';
import { FINANCE_COLLECTORS, FINANCE_MANAGERS } from '@/shared/utils/finance-roles';

const router = Router();
const controller = new CashController();

/** Who follows the cash and writes down what is spent, and who may cancel a line. */
const keepers = authorize(...FINANCE_COLLECTORS);
const managers = authorize(...FINANCE_MANAGERS);

router.use(authenticate);

router.post(
  '/expenses',
  keepers,
  validate({ body: createExpenseSchema }),
  controller.createExpense,
);
router.get('/expenses', keepers, validate({ query: expenseQuerySchema }), controller.listExpenses);
router.post(
  '/expenses/:id/void',
  managers,
  validate({ params: expenseParamsSchema, body: voidExpenseSchema }),
  controller.voidExpense,
);
router.get('/journal', keepers, validate({ query: journalQuerySchema }), controller.journal);
router.get(
  '/journal/export',
  keepers,
  validate({ query: journalExportQuerySchema }),
  controller.journalExport,
);

export { router as cashRouter };
