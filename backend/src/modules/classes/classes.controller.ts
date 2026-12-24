import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import type { CreateClassDto, UpdateClassDto } from '@/modules/classes/classes.schema';
import { ClassesService } from '@/modules/classes/classes.service';
import { ClassCoursesService } from '@/modules/classes/class-courses.service';
import {
  assertSubSchoolAllowed,
  resolveSubSchoolId,
} from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';

export class ClassesController {
  private readonly service = new ClassesService();
  private readonly classCourses = new ClassCoursesService();

  getAll = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findAll(subSchoolId);
    respond(res, data);
  });

  getById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findById(req.params.id, subSchoolId);
    respond(res, data);
  });

  create = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const body = req.body as CreateClassDto;
    await assertSubSchoolAllowed(req, body.subSchoolId);
    const data = await this.service.create(body);
    respond(res, data, 201);
  });

  update = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.update(req.params.id, subSchoolId, req.body as UpdateClassDto);
    respond(res, data);
  });

  remove = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    await this.service.remove(req.params.id, subSchoolId);
    res.status(204).send();
  });

  courseList = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    respond(res, await this.classCourses.list(req.params.id!, subSchoolId));
  });

  courseSet = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { coefficient, teacherId } = req.body as {
      coefficient?: number | null;
      teacherId?: string | null;
    };
    await this.classCourses.set(req.params.id!, req.params.courseId!, subSchoolId, {
      coefficient,
      teacherId,
    });
    respond(res, await this.classCourses.list(req.params.id!, subSchoolId));
  });

  courseCopy = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const { fromClassId } = req.body as { fromClassId: string };
    respond(res, await this.classCourses.copy(req.params.id!, fromClassId, subSchoolId));
  });

  courseRemove = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    await this.classCourses.unlink(req.params.id!, req.params.courseId!, subSchoolId);
    res.status(204).send();
  });
}
