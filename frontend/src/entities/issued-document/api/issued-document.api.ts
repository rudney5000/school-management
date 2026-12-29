import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type {
  DocumentVerification,
  FamilyDocument,
  IssueContext,
  IssueBulletinDto,
  IssueEnrollmentDto,
  IssuePayslipDto,
  IssueResultsSummaryDto,
  IssueTeacherContractDto,
  IssuedDocument,
  IssuedDocumentType,
  PreviewIssueDto,
} from '@entities/issued-document/model/types';

export class IssuedDocumentApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  list({
    subjectIds,
    ...params
  }: {
    subSchoolId: string;
    documentType?: IssuedDocumentType;
    subjectId?: string;
    subjectIds?: string[];
    limit?: number;
  }) {
    return this.handleRequest<IssuedDocument[]>(
      this._baseApi.get('/documents/issued', {
        ...params,
        ...(subjectIds ? { subjectIds: subjectIds.join(',') } : {}),
      }),
    );
  }

  issueBulletin({ subSchoolId, replaces, requestId, ...params }: IssueBulletinDto) {
    return this.handleRequest<IssuedDocument>(
      this._baseApi.post('/documents/issued', {
        type: 'bulletin',
        subSchoolId,
        params,
        ...(replaces ? { replaces } : {}),
        requestId,
      }),
    );
  }

  /** The fiche d'inscription of one enrollment, signed by whoever issues it. */
  issueEnrollment({ subSchoolId, studentId, enrollmentId }: IssueEnrollmentDto) {
    return this.handleRequest<IssuedDocument>(
      this._baseApi.post('/documents/issued', {
        type: 'enrollment',
        subSchoolId,
        params: { studentId, enrollmentId },
      }),
    );
  }

  /** The contract of one teacher, signed by whoever issues it. */
  issueTeacherContract({ subSchoolId, teacherId }: IssueTeacherContractDto) {
    return this.handleRequest<IssuedDocument>(
      this._baseApi.post('/documents/issued', {
        type: 'teacher_contract',
        subSchoolId,
        params: { teacherId },
      }),
    );
  }

  /** The payslip of one paid line of the payroll, signed by whoever issues it. */
  issuePayslip({ subSchoolId, payrollId }: IssuePayslipDto) {
    return this.handleRequest<IssuedDocument>(
      this._baseApi.post('/documents/issued', {
        type: 'payslip',
        subSchoolId,
        params: { payrollId },
      }),
    );
  }

  /** The results of a term for some classes, signed by whoever issues it. */
  issueResultsSummary({
    subSchoolId,
    academicPeriodId,
    classIds,
    sex,
    courseId,
  }: IssueResultsSummaryDto) {
    return this.handleRequest<IssuedDocument>(
      this._baseApi.post('/documents/issued', {
        type: 'results_summary',
        subSchoolId,
        params: {
          academicPeriodId,
          ...(classIds ? { classIds } : {}),
          ...(sex ? { sex } : {}),
          ...(courseId ? { courseId } : {}),
        },
      }),
    );
  }

  /** The document rendered with its real data, marked as a draft. */
  async previewIssue(dto: PreviewIssueDto): Promise<Blob> {
    const response = await this._baseApi.axiosInstance.post('/documents/preview', dto, {
      responseType: 'blob',
    });
    return response.data as Blob;
  }

  /**
   * A free document: the chosen template and the values typed in its fields.
   * With a `studentId`, the student and their parents find it in their account.
   */
  issueFree(
    subSchoolId: string,
    templateId: string,
    fields: Record<string, string>,
    studentId?: string,
    requestId?: string,
  ) {
    return this.handleRequest<IssuedDocument>(
      this._baseApi.post('/documents/issued', {
        type: 'free',
        subSchoolId,
        templateId,
        fields,
        params: studentId ? { studentId } : {},
        requestId,
      }),
    );
  }

  /** The school and the signer a document issued now would print. */
  issueContext(subSchoolId: string) {
    return this.handleRequest<IssueContext>(
      this._baseApi.get('/documents/context', { subSchoolId }),
    );
  }

  /** What the student record can fill, by field key. */
  prefill(studentId: string, subSchoolId: string) {
    return this.handleRequest<{ fields: Record<string, string> }>(
      this._baseApi.get(`/documents/prefill/${encodeURIComponent(studentId)}`, { subSchoolId }),
    );
  }

  /** The documents of the signed-in student, or of the parent's children. */
  listMine() {
    return this.handleRequest<FamilyDocument[]>(this._baseApi.get('/documents/mine'));
  }

  async downloadMine(id: string): Promise<Blob> {
    const response = await this._baseApi.axiosInstance.get(
      `/documents/mine/${encodeURIComponent(id)}/pdf`,
      { responseType: 'blob' },
    );
    return response.data as Blob;
  }

  /** The stored PDF, byte for byte. */
  async downloadPdf(id: string): Promise<Blob> {
    const response = await this._baseApi.axiosInstance.get(
      `/documents/issued/${encodeURIComponent(id)}/pdf`,
      { responseType: 'blob' },
    );
    return response.data as Blob;
  }

  /** The figures of a results summary as a spreadsheet (CSV). */
  async downloadSheet(id: string): Promise<Blob> {
    const response = await this._baseApi.axiosInstance.get(
      `/documents/issued/${encodeURIComponent(id)}/csv`,
      { responseType: 'blob' },
    );
    return response.data as Blob;
  }

  revoke(id: string, reason: string) {
    return this.handleRequest<IssuedDocument>(
      this._baseApi.post(`/documents/issued/${encodeURIComponent(id)}/revoke`, { reason }),
    );
  }

  /** Public: no token needed. */
  verify(id: string) {
    return this.handleRequest<DocumentVerification>(
      this._baseApi.get(`/documents/verify/${encodeURIComponent(id)}`),
    );
  }
}

export const issuedDocumentApi = new IssuedDocumentApi();
