import { Router } from 'express';
import { z } from 'zod';
import { ExamsController, ExamResultsController, ExamSheetController } from './exams.controller';
import {
  bulkUpsertExamResultsSchema,
  createExamSchema,
  examListQuerySchema,
  examParamsSchema,
  examResultsParamsSchema,
  studentResultsParamsSchema,
} from '@/modules/exams/exams.schema';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import { validate } from '@/shared/utils/validate';
import { subSchoolQuerySchema, updateStudentSchema } from '@/modules/students/students.schema';
import { restrictToOwnStudent } from '@/middleware/restrict-to-own-student';

const examsController = new ExamsController();
const examResultsController = new ExamResultsController();

const sheetController = new ExamSheetController();

const router = Router();

router.get(
  '/',
  authenticate,
  authorize('admin', 'director', 'teacher', 'student', 'super_admin'),
  validate({
    query: examListQuerySchema,
  }),
  examsController.getAll,
);

// The sheet a teacher fills in by hand, and its reading back (ADR-010 D5). Whoever
// may enter the exam's results; the service checks it is theirs.
const sheetRoles = authorize('admin', 'director', 'teacher', 'super_admin', 'worker', 'secretary');
const sheetBody = z
  .object({ code: z.string().min(1).max(30), text: z.string().max(20_000) })
  .strict();

router.get(
  '/:id/roster',
  authenticate,
  sheetRoles,
  validate({ params: examParamsSchema, query: subSchoolQuerySchema }),
  sheetController.roster,
);
router.get(
  '/:id/sheet',
  authenticate,
  sheetRoles,
  validate({ params: examParamsSchema }),
  sheetController.pdf,
);
router.post(
  '/:id/sheet/read',
  authenticate,
  sheetRoles,
  validate({ params: examParamsSchema, body: sheetBody }),
  sheetController.read,
);

router.get(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'teacher', 'parent', 'student', 'super_admin'),
  validate({
    params: examParamsSchema,
    query: subSchoolQuerySchema,
  }),
  examsController.getById,
);

router.get(
  '/me/children',
  authenticate,
  authorize('parent'),
  validate({
    query: subSchoolQuerySchema,
  }),
  examsController.getMyChildrenExams,
);

router.post(
  '/',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'teacher'),
  validate({
    body: createExamSchema,
  }),
  examsController.create,
);
router.patch(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'teacher'),
  validate({
    params: examParamsSchema,
    query: subSchoolQuerySchema,
    body: updateStudentSchema,
  }),
  examsController.update,
);
router.delete(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'teacher'),
  validate({
    params: examParamsSchema,
    query: subSchoolQuerySchema,
  }),
  examsController.remove,
);

router.get(
  '/:examId/results',
  authenticate,
  // Every student's mark in the exam: not for a student, who has their own route below.
  authorize('admin', 'director', 'teacher', 'super_admin'),
  validate({
    params: examResultsParamsSchema,
    query: subSchoolQuerySchema,
  }),
  examResultsController.getByExam,
);

router.get(
  '/students/:studentId/results',
  authenticate,
  authorize('admin', 'director', 'teacher', 'student', 'parent', 'super_admin'),
  validate({
    params: studentResultsParamsSchema,
    query: subSchoolQuerySchema,
  }),
  restrictToOwnStudent(),
  examResultsController.getByStudent,
);

router.post(
  '/results/bulk',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'teacher', 'worker', 'secretary'),
  validate({
    body: bulkUpsertExamResultsSchema,
  }),
  examResultsController.bulkUpsert,
);

export { router as examsRouter };
