import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import {
  CreateStudentDto,
  ImportStudentsDto,
  UpdateStudentDto,
} from '@/modules/students/students.schema';
import { StudentsImportService } from '@/modules/students/import/students-import.service';
import { StudentPhotoService } from '@/modules/students/photo/student-photo.service';
import { StudentsService } from '@/modules/students/students.service';
import { AppError } from '@/shared/errors/app-error';
import { readableStudentIds } from '@/shared/utils/resolvers/readable-students';
import {
  assertSubSchoolAllowed,
  resolveSubSchoolId,
} from '@/shared/utils/resolvers/subSchoolId/subSchool.resolver';

import { assertInCampus } from '@/shared/utils/campus-ownership';

export class StudentsController {
  private readonly service = new StudentsService();
  private readonly importer = new StudentsImportService();
  private readonly photos = new StudentPhotoService();

  getAll = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findAll(subSchoolId, await readableStudentIds(req.user!));
    respond(res, data);
  });

  getById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findById(req.params.id, subSchoolId);
    respond(res, data);
  });

  /** The student's own record, for the account of a student. */
  getMe = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const [studentId] = (await readableStudentIds(req.user!)) ?? [];
    if (!studentId) {
      throw new AppError('FORBIDDEN', 'Aucun profil élève associé à ce compte', 403);
    }
    const data = await this.service.findById(studentId, subSchoolId);
    respond(res, data);
  });

  getUnassigned = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const data = await this.service.findUnassigned(subSchoolId);
    respond(res, data);
  });

  getMyChildren = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AppError('UNAUTHORIZED', 'Utilisateur non authentifié', 401);
    }

    const subSchoolId = await resolveSubSchoolId(req);
    const children = await this.service.resolveChildrenForParent(req.user.id, subSchoolId);
    respond(res, children);
  });

  /** The photo of a student as a small data URL, for the screen; 404 when there is none. */
  getPhoto = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    await this.photos.assertStudent(req.params.id, subSchoolId);
    const photo = await this.photos.dataUrlOf(req.params.id);
    if (!photo) throw new AppError('NOT_FOUND', 'Photo introuvable', 404);
    res.setHeader('Cache-Control', 'private, max-age=300');
    respond(res, { photo });
  });

  /** The body is the picture itself: it is reduced to a portrait and kept. */
  setPhoto = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new AppError('BAD_REQUEST', 'Envoyez une image JPEG, PNG ou WebP', 400);
    }
    await this.photos.set(req.params.id, subSchoolId, req.body);
    respond(res, { hasPhoto: true });
  });

  removePhoto = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    await this.photos.remove(req.params.id, subSchoolId);
    res.status(204).send();
  });

  /** Reads a list of students; creates them unless it is only a first look. */
  importList = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const input = req.body as ImportStudentsDto;
    await assertSubSchoolAllowed(req, input.subSchoolId);
    respond(res, await this.importer.run(input));
  });

  assignMatricules = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const { subSchoolId } = req.body as { subSchoolId: string };
    await assertSubSchoolAllowed(req, subSchoolId);
    respond(res, await this.service.assignMissingMatricules(subSchoolId));
  });

  create = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const input = req.body as CreateStudentDto;
    await assertSubSchoolAllowed(req, input.subSchoolId);
    await assertInCampus(input.subSchoolId, { classId: input.classId, parentId: input.parentId });
    const data = await this.service.create(input);
    respond(res, data, 201);
  });

  update = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    const changes = req.body as UpdateStudentDto;
    await assertInCampus(subSchoolId, { parentId: changes.parentId });
    const data = await this.service.update(req.params.id, subSchoolId, changes);
    respond(res, data);
  });

  remove = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const subSchoolId = await resolveSubSchoolId(req);
    await this.service.softDelete(req.params.id, subSchoolId);
    res.status(204).send();
  });
}
