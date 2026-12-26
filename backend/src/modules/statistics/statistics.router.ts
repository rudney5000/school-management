import { Router } from 'express';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { FINANCE_MANAGERS } from '@/shared/utils/finance-roles';
import { validate } from '@/shared/utils/validate';
import { StatisticsController } from './statistics.controller';
import {
  attendanceQuerySchema,
  enrollmentExportQuerySchema,
  enrollmentQuerySchema,
  feesExportQuerySchema,
  feesQuerySchema,
  resultsQuerySchema,
  teachersQuerySchema,
} from './statistics.schema';

const router = Router();
const controller = new StatisticsController();

router.use(authenticate);

// The fees are the treasurer's figures too; the rest of the statistics stay with the direction.
router.get(
  '/fees',
  authorize(...FINANCE_MANAGERS),
  validate({ query: feesQuerySchema }),
  controller.fees,
);
router.get(
  '/fees/export',
  authorize(...FINANCE_MANAGERS),
  validate({ query: feesExportQuerySchema }),
  controller.feesExport,
);

router.use(authorize('admin', 'director'));

router.get('/enrollment', validate({ query: enrollmentQuerySchema }), controller.enrollment);
router.get('/attendance', validate({ query: attendanceQuerySchema }), controller.attendance);

router.get('/results', validate({ query: resultsQuerySchema }), controller.results);

router.get(
  '/results/export',
  validate({ query: enrollmentExportQuerySchema }),
  controller.resultsExport,
);

router.get(
  '/attendance/export',
  validate({ query: enrollmentExportQuerySchema }),
  controller.attendanceExport,
);

router.get('/teachers', validate({ query: teachersQuerySchema }), controller.teachers);

router.get(
  '/teachers/export',
  validate({ query: enrollmentExportQuerySchema }),
  controller.teachersExport,
);

router.get(
  '/enrollment/export',
  validate({ query: enrollmentExportQuerySchema }),
  controller.enrollmentExport,
);

export { router as statisticsRouter };
