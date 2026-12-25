import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import {
  attendanceQuerySchema,
  attendanceSummaryQuerySchema,
  BulkUpsertStudentAttendanceDto,
  BulkUpsertTeacherAttendanceDto,
  CreateStudentAttendanceDto,
  CreateTeacherAttendanceDto,
  UpdateStudentAttendanceDto,
  UpdateTeacherAttendanceDto,
} from '@/modules/attendances/attendances.schema';
import {
  AttendanceSummaryService,
  StudentAttendanceService,
  TeacherAttendanceService,
} from '@/modules/attendances/attendances.service';
import { AppError } from '@/shared/errors/app-error';
import {
  assertSubSchoolAllowed,
  resolveSubSchoolId,
} from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';
import {
  resolveEntryTeacher,
  resolveEntryTeachers,
} from '@/shared/utils/resolvers/entry-teacher.resolver';

import { assertInCampus } from '@/shared/utils/campus-ownership';

export class StudentAttendanceController {
  private readonly service = new StudentAttendanceService();

  getAll = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const query = attendanceQuerySchema.parse({
      ...req.query,
      subSchoolId,
    });
    const data = await this.service.findAll(query);
    respond(res, data);
  });

  getById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findById(req.params.id, subSchoolId);
    respond(res, data);
  });

  getMyChildrenAttendance = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError('UNAUTHORIZED', 'Utilisateur non authentifié', 401);
    }
    const subSchoolId = await resolveSubSchoolId(req);
    const query = attendanceQuerySchema.parse({
      ...req.query,
      subSchoolId,
    });
    const data = await this.service.findAllForParent(req.user.id, query);
    respond(res, data);
  });

  create = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const body = req.body as CreateStudentAttendanceDto;
    await assertSubSchoolAllowed(req, body.subSchoolId);
    await assertInCampus(body.subSchoolId, body);
    const teacherId = await resolveEntryTeacher(req, body.subSchoolId, body.teacherId);
    const data = await this.service.create(
      { ...body, teacherId: teacherId ?? undefined },
      req.user!.id,
    );
    respond(res, data, 201);
  });

  bulkUpsert = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const body = req.body as BulkUpsertStudentAttendanceDto;
    await assertSubSchoolAllowed(req, body.subSchoolId);
    await assertInCampus(body.subSchoolId, {
      classIds: body.records.map((record) => record.classId),
      courseIds: body.records.map((record) => record.courseId),
      teacherIds: body.records.map((record) => record.teacherId),
    });
    const teacherIds = await resolveEntryTeachers(
      req,
      body.subSchoolId,
      body.records.map((r) => r.teacherId),
    );
    const records = body.records.map((r, i) => ({ ...r, teacherId: teacherIds[i] ?? undefined }));
    const data = await this.service.bulkUpsert({ ...body, records }, req.user!.id);
    respond(res, data, 201);
  });

  update = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { teacherId: requested, ...changes } = req.body as UpdateStudentAttendanceDto;
    await assertInCampus(subSchoolId, changes);
    // Only a teacher, or a delegate naming one, changes whom it is recorded for.
    const teacherId =
      req.user!.role === 'teacher' || requested
        ? await resolveEntryTeacher(req, subSchoolId, requested)
        : undefined;
    const data = await this.service.update(req.params.id, subSchoolId, changes, {
      recordedBy: req.user!.id,
      teacherId,
    });
    respond(res, data);
  });

  remove = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    await this.service.delete(req.params.id, subSchoolId, req.user!.id);
    res.status(204).send();
  });
}

export class TeacherAttendanceController {
  private readonly service = new TeacherAttendanceService();

  getAll = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const query = attendanceQuerySchema.parse({
      ...req.query,
      subSchoolId,
    });
    const data = await this.service.findAll(query);
    respond(res, data);
  });

  getById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findById(req.params.id, subSchoolId);
    respond(res, data);
  });

  getMyChildrenTeachersAttendance = asyncHandler(
    async (req: Request, res: Response): Promise<void> => {
      if (!req.user) {
        throw new AppError('UNAUTHORIZED', 'Utilisateur non authentifié', 401);
      }
      const subSchoolId = await resolveSubSchoolId(req);
      const query = attendanceQuerySchema.parse({
        ...req.query,
        subSchoolId,
      });
      const data = await this.service.findAllForParent(req.user.id, query);
      respond(res, data);
    },
  );

  create = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const body = req.body as CreateTeacherAttendanceDto;
    await assertSubSchoolAllowed(req, body.subSchoolId);
    await resolveEntryTeachers(req, body.subSchoolId, [body.teacherId]);
    const data = await this.service.create(body);
    respond(res, data, 201);
  });

  bulkUpsert = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const body = req.body as BulkUpsertTeacherAttendanceDto;
    await assertSubSchoolAllowed(req, body.subSchoolId);
    await resolveEntryTeachers(
      req,
      body.subSchoolId,
      body.records.map((r) => r.teacherId),
    );
    const data = await this.service.bulkUpsert(body);
    respond(res, data, 201);
  });

  update = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.update(
      req.params.id,
      subSchoolId,
      req.body as UpdateTeacherAttendanceDto,
    );
    respond(res, data);
  });

  remove = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    await this.service.delete(req.params.id, subSchoolId);
    res.status(204).send();
  });
}

export class AttendanceSummaryController {
  private readonly service = new AttendanceSummaryService();

  get = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const query = attendanceSummaryQuerySchema.parse({ ...req.query, subSchoolId });
    respond(res, await this.service.summarize(query));
  });
}
