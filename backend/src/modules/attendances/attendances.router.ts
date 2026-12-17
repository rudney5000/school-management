import { Router } from 'express';
import { validate } from '@/shared/utils/validate';
import { authenticate } from '@/middleware/authenticate';
import { authorize } from '@/middleware/authorize';
import {
  AttendanceSummaryController,
  StudentAttendanceController,
  TeacherAttendanceController,
} from '@/modules/attendances/attendances.controller';
import {
  attendanceQuerySchema,
  attendanceSummaryQuerySchema,
  bulkUpsertStudentAttendanceSchema,
  bulkUpsertTeacherAttendanceSchema,
  createStudentAttendanceSchema,
  createTeacherAttendanceSchema,
  studentAttendanceParamsSchema,
  subSchoolQuerySchema,
  teacherAttendanceParamsSchema,
  updateStudentAttendanceSchema,
  updateTeacherAttendanceSchema,
} from '@/modules/attendances/attendances.schema';

const studentRouter = Router();
const studentController = new StudentAttendanceController();

studentRouter.get(
  '/my-children',
  authenticate,
  authorize('parent'),
  validate({
    query: attendanceQuerySchema,
  }),
  studentController.getMyChildrenAttendance,
);

studentRouter.get(
  '/',
  authenticate,
  authorize('admin', 'director', 'teacher', 'student', 'super_admin', 'secretary'),
  validate({
    query: attendanceQuerySchema,
  }),
  studentController.getAll,
);

studentRouter.get(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'teacher', 'student', 'super_admin', 'secretary'),
  validate({
    params: studentAttendanceParamsSchema,
    query: subSchoolQuerySchema,
  }),
  studentController.getById,
);

studentRouter.post(
  '/',
  authenticate,
  authorize('admin', 'director', 'teacher', 'super_admin', 'secretary'),
  validate({
    body: createStudentAttendanceSchema,
  }),
  studentController.create,
);

studentRouter.post(
  '/bulk',
  authenticate,
  authorize('admin', 'director', 'teacher', 'super_admin', 'secretary'),
  validate({
    body: bulkUpsertStudentAttendanceSchema,
  }),
  studentController.bulkUpsert,
);

studentRouter.patch(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'teacher', 'super_admin', 'secretary'),
  validate({
    params: studentAttendanceParamsSchema,
    query: subSchoolQuerySchema,
    body: updateStudentAttendanceSchema,
  }),
  studentController.update,
);

studentRouter.delete(
  '/:id',
  authenticate,
  authorize('admin', 'super_admin'),
  validate({
    params: studentAttendanceParamsSchema,
    query: subSchoolQuerySchema,
  }),
  studentController.remove,
);

const teacherRouter = Router();
const teacherController = new TeacherAttendanceController();

teacherRouter.get(
  '/my-children-teachers',
  authenticate,
  authorize('parent'),
  validate({
    query: attendanceQuerySchema,
  }),
  teacherController.getMyChildrenTeachersAttendance,
);

teacherRouter.get(
  '/',
  authenticate,
  authorize('admin', 'director', 'teacher', 'super_admin', 'student', 'secretary'),
  validate({
    query: attendanceQuerySchema,
  }),
  teacherController.getAll,
);

teacherRouter.get(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'teacher', 'super_admin', 'student', 'secretary'),
  validate({
    params: teacherAttendanceParamsSchema,
    query: subSchoolQuerySchema,
  }),
  teacherController.getById,
);

teacherRouter.post(
  '/',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({ body: createTeacherAttendanceSchema }),
  teacherController.create,
);

teacherRouter.post(
  '/bulk',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({
    body: bulkUpsertTeacherAttendanceSchema,
  }),
  teacherController.bulkUpsert,
);

teacherRouter.patch(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({
    params: teacherAttendanceParamsSchema,
    query: subSchoolQuerySchema,
    body: updateTeacherAttendanceSchema,
  }),
  teacherController.update,
);

teacherRouter.delete(
  '/:id',
  authenticate,
  authorize('admin', 'director', 'super_admin', 'secretary'),
  validate({
    params: teacherAttendanceParamsSchema,
    query: subSchoolQuerySchema,
  }),
  teacherController.remove,
);

const summaryRouter = Router();
const summaryController = new AttendanceSummaryController();

// School-wide figures: for the staff, not for students or parents.
summaryRouter.get(
  '/',
  authenticate,
  authorize('admin', 'director', 'teacher', 'super_admin', 'secretary'),
  validate({
    query: attendanceSummaryQuerySchema,
  }),
  summaryController.get,
);

export { summaryRouter as attendanceSummaryRouter };
export { studentRouter as studentAttendanceRouter };
export { teacherRouter as teacherAttendanceRouter };
