import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { ExamRoster, SheetReading } from '@entities/exams/model/sheet';
import type {
  BulkUpsertExamResultsDto,
  CreateExamDto,
  Exam,
  ExamListQueryDto,
  ExamParamsDto,
  ExamResult,
  ExamResultWithExam,
  UpdateExamDto,
} from '@entities/exams';

export class ExamApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  getAll(params?: ExamListQueryDto) {
    return this.handleRequest<Exam[]>(this._baseApi.get('/exams', params), (raw) => raw as Exam[]);
  }

  getById(params: ExamParamsDto, subSchoolId?: string) {
    return this.handleRequest<Exam>(
      this._baseApi.get(`/exams/${params.id}`, subSchoolId ? { subSchoolId } : undefined),
      (raw) => raw as Exam,
    );
  }

  getMyChildrenExams(subSchoolId: string) {
    return this.handleRequest<Exam[]>(
      this._baseApi.get('/exams/me/children', { subSchoolId }),
      (raw) => raw as Exam[],
    );
  }

  create(payload: CreateExamDto) {
    return this.handleRequest<Exam>(this._baseApi.post('/exams', payload), (raw) => raw as Exam);
  }

  update(id: string, payload: UpdateExamDto, subSchoolId: string) {
    return this.handleRequest<Exam>(
      this._baseApi.patch(`/exams/${id}`, payload, { subSchoolId }),
      (raw) => raw as Exam,
    );
  }

  delete(id: string, subSchoolId: string) {
    return this.handleRequest(this._baseApi.delete(`/exams/${id}`, { subSchoolId }), undefined);
  }

  getResults(examId: string, subSchoolId?: string) {
    return this.handleRequest<ExamResult[]>(
      this._baseApi.get(`/exams/${examId}/results`, subSchoolId ? { subSchoolId } : undefined),
      (raw) => raw as ExamResult[],
    );
  }

  getResultsByStudent(studentId: string, subSchoolId: string) {
    return this.handleRequest<ExamResultWithExam[]>(
      this._baseApi.get(`/exams/students/${studentId}/results`, { subSchoolId }),
      (raw) => raw as ExamResultWithExam[],
    );
  }

  roster(examId: string, subSchoolId?: string) {
    return this.handleRequest<ExamRoster>(
      this._baseApi.get(`/exams/${examId}/roster`, subSchoolId ? { subSchoolId } : undefined),
    );
  }

  readSheet(examId: string, code: string, text: string) {
    return this.handleRequest<SheetReading>(
      this._baseApi.post(`/exams/${examId}/sheet/read`, { code, text }),
    );
  }

  /** The sheet to print, as the server makes it: nothing is stored. */
  async downloadSheet(examId: string, locale: string): Promise<Blob> {
    const response = await this._baseApi.axiosInstance.get(`/exams/${examId}/sheet`, {
      params: { locale },
      responseType: 'blob',
    });
    return response.data as Blob;
  }

  bulkUpsertResults(payload: BulkUpsertExamResultsDto & { correctionReason?: string }) {
    // The reason of a correction of a closed period travels in the address (ADR-010 D5).
    const { correctionReason, ...body } = payload;
    return this.handleRequest<ExamResult[]>(
      this._baseApi.post(
        '/exams/results/bulk',
        body,
        correctionReason ? { correctionReason } : undefined,
      ),
      (raw) => raw as ExamResult[],
    );
  }
}
export const examApi = new ExamApi();
