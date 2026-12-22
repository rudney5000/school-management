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

  delete(id: string, subSchoolId: string) {
    return this.handleRequest(this._baseApi.delete(`/students/${id}`, { subSchoolId }), undefined);
  }
}
export const studentApi = new StudentApi();
