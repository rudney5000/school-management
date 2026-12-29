import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { StudentParamsDto, StudentListQueryDto } from '@entities/student/model/dto';
import type {
  CreateStudentDto,
  ImportReport,
  ImportStudentsDto,
  Student,
  UpdateStudentDto,
} from '@entities/student';

export class StudentApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  getAll(params?: StudentListQueryDto) {
    return this.handleRequest<Student[]>(
      this._baseApi.get('/students', params),
      (raw) => raw as Student[],
    );
  }

  getById(params: StudentParamsDto) {
    return this.handleRequest<Student>(
      this._baseApi.get(`/students/${params.id}`, { subSchoolId: params.subSchoolId }),
      (raw) => raw as Student,
    );
  }

  /** Reads a school's list of students: a first look with `dryRun`, then the creation. */
  importList(dto: ImportStudentsDto) {
    return this.handleRequest<ImportReport>(this._baseApi.post('/students/import', dto));
  }

  /** Gives a matricule to the students of the campus that have none. */
  assignMatricules(subSchoolId: string) {
    return this.handleRequest<{ assigned: number }>(
      this._baseApi.post('/students/matricules', { subSchoolId }),
    );
  }

  getUnassigned(subSchoolId: string) {
    return this.handleRequest<Student[]>(
      this._baseApi.get('/students/unassigned', { subSchoolId }),
      (raw) => raw as Student[],
    );
  }

  /** The record of the signed-in student. */
  getMe(subSchoolId: string) {
    return this.handleRequest<Student>(
      this._baseApi.get('/students/me', { subSchoolId }),
      (raw) => raw as Student,
    );
  }

  getMyChildren(subSchoolId: string) {
    return this.handleRequest<Student[]>(
      this._baseApi.get('/students/me/children', { subSchoolId }),
      (raw) => raw as Student[],
    );
  }

  create(payload: CreateStudentDto) {
    return this.handleRequest<Student>(
      this._baseApi.post('/students', payload),
      (raw) => raw as Student,
    );
  }

  update(id: string, payload: UpdateStudentDto, subSchoolId: string) {
    return this.handleRequest<Student>(
      this._baseApi.patch(`/students/${id}`, payload, { subSchoolId }),
      (raw) => raw as Student,
    );
  }

  /** The photo as a small data URL: it is private, so it cannot be a plain image address. */
  getPhoto(id: string) {
    return this.handleRequest<string>(
      this._baseApi.get(`/students/${id}/photo`),
      (raw) => (raw as { photo: string }).photo,
    );
  }

  /** Replaces the photo with this picture (PNG, JPEG or WebP): the body is the file itself. */
  setPhoto(id: string, picture: Blob) {
    return this.handleRequest<undefined>(
      this._baseApi.put(`/students/${id}/photo`, picture, {
        headers: { 'Content-Type': picture.type },
      }),
      () => undefined,
    );
  }

  removePhoto(id: string) {
    return this.handleRequest<undefined>(
      this._baseApi.delete(`/students/${id}/photo`),
      () => undefined,
    );
  }

  delete(id: string, subSchoolId: string) {
    return this.handleRequest(this._baseApi.delete(`/students/${id}`, { subSchoolId }), undefined);
  }
}
export const studentApi = new StudentApi();
