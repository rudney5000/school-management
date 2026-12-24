import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { ClassParamsDto, ClassListQueryDto } from '@entities/class/model/dto';
import type { CreateClassDto, Class, UpdateClassDto } from '@entities/class';
import type { ClassSubjects, CopySubjectsResult } from '@entities/class/model/subjects';

export class ClassApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  getAll(params?: ClassListQueryDto) {
    return this.handleRequest<Class[]>(
      this._baseApi.get('/classes', params),
      (raw) => raw as Class[],
    );
  }

  getById(params: ClassParamsDto, subSchoolId: string) {
    return this.handleRequest<Class>(
      this._baseApi.get(`/classes/${params.id}`, { subSchoolId }),
      (raw) => raw as Class,
    );
  }

  create(payload: CreateClassDto) {
    return this.handleRequest<Class>(
      this._baseApi.post('/classes', payload),
      (raw) => raw as Class,
    );
  }

  update(id: string, payload: UpdateClassDto, subSchoolId: string) {
    return this.handleRequest<Class>(
      this._baseApi.patch(`/classes/${id}`, payload, { subSchoolId }),
      (raw) => raw as Class,
    );
  }

  /** Every subject of the school, with whether the class has it and its coefficient there. */
  subjects(classId: string) {
    return this.handleRequest<ClassSubjects>(
      this._baseApi.get(`/classes/${encodeURIComponent(classId)}/courses`),
    );
  }

  /**
   * Gives the subject to the class, or changes its coefficient or its teacher. A value of `null`
   * takes it away (the teacher of the subject then teaches it); what is not given stays as it is.
   */
  setSubject(
    classId: string,
    courseId: string,
    changes: { coefficient?: number | null; teacherId?: string | null },
  ) {
    return this.handleRequest<ClassSubjects>(
      this._baseApi.put(
        `/classes/${encodeURIComponent(classId)}/courses/${encodeURIComponent(courseId)}`,
        changes,
      ),
    );
  }

  /** Completes the class with the subjects and coefficients of another one; overwrites nothing. */
  copySubjects(classId: string, fromClassId: string) {
    return this.handleRequest<CopySubjectsResult>(
      this._baseApi.post(`/classes/${encodeURIComponent(classId)}/courses/copy`, { fromClassId }),
    );
  }

  removeSubject(classId: string, courseId: string) {
    return this.handleRequest<void>(
      this._baseApi.delete(
        `/classes/${encodeURIComponent(classId)}/courses/${encodeURIComponent(courseId)}`,
      ),
      undefined,
    );
  }

  delete(id: string, subSchoolId: string) {
    return this.handleRequest(this._baseApi.delete(`/classes/${id}`, { subSchoolId }), undefined);
  }
}
export const classApi = new ClassApi();
