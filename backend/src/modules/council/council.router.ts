import { Router } from 'express';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { validate } from '@/shared/utils/validate';
import { CouncilController } from './council.controller';
import {
  classPeriodParamsSchema,
  fillDecisionSchema,
  setDecisionSchema,
  studentPeriodParamsSchema,
} from './council.schema';

const router = Router();
const controller = new CouncilController();

router.use(authenticate);

/**
 * Who reads the decisions, and who writes them: the direction decides, the teachers read. The
 * secretary has no access to the grades, so none of the screen either.
 */
const readers = authorize('admin', 'director', 'teacher');
const writers = authorize('admin', 'director');

router.get(
  '/periods/:periodId/classes/:classId',
  readers,
  validate({ params: classPeriodParamsSchema }),
  controller.ofClass,
);
router.put(
  '/periods/:periodId/students/:studentId',
  writers,
  validate({ params: studentPeriodParamsSchema, body: setDecisionSchema }),
  controller.set,
);
router.post(
  '/periods/:periodId/classes/:classId/fill',
  writers,
  validate({ params: classPeriodParamsSchema, body: fillDecisionSchema }),
  controller.fill,
);

export { router as councilRouter };
