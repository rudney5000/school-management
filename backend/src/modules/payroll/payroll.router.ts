import { Router } from 'express';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { validate } from '@/shared/utils/validate';
import { PayrollController } from './payroll.controller';
import {
  cancelPayrollSchema,
  generateSchema,
  monthQuerySchema,
  payPayrollSchema,
  payrollParamsSchema,
  updatePayrollSchema,
} from './payroll.schema';

const router = Router();
const controller = new PayrollController();

/** A salary is private: the direction alone opens a month, adjusts a line and pays it. */
const managers = authorize('admin', 'director');

router.use(authenticate, managers);

router.get('/', validate({ query: monthQuerySchema }), controller.list);
router.post('/generate', validate({ body: generateSchema }), controller.generate);
router.patch(
  '/:id',
  validate({ params: payrollParamsSchema, body: updatePayrollSchema }),
  controller.update,
);
router.post(
  '/:id/pay',
  validate({ params: payrollParamsSchema, body: payPayrollSchema }),
  controller.pay,
);
router.post(
  '/:id/cancel',
  validate({ params: payrollParamsSchema, body: cancelPayrollSchema }),
  controller.cancel,
);

export { router as payrollRouter };
