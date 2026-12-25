import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type {
  AttendanceStatistics,
  EnrollmentStatistics,
  FeeStatistics,
  ResultStatistics,
  TeacherStatistics,
} from '@entities/statistics/model/types';

export class StatisticsApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  enrollment(year?: string) {
    return this.handleRequest<EnrollmentStatistics>(
      this._baseApi.get('/statistics/enrollment', year ? { year } : undefined),
    );
  }

  attendance(year?: string) {
    return this.handleRequest<AttendanceStatistics>(
      this._baseApi.get('/statistics/attendance', year ? { year } : undefined),
    );
  }

  results(year?: string) {
    return this.handleRequest<ResultStatistics>(
      this._baseApi.get('/statistics/results', year ? { year } : undefined),
    );
  }

  fees(year?: string, currencyId?: string) {
    return this.handleRequest<FeeStatistics>(
      this._baseApi.get('/statistics/fees', {
        ...(year && { year }),
        ...(currencyId && { currencyId }),
      }),
    );
  }

  teachers(year?: string) {
    return this.handleRequest<TeacherStatistics>(
      this._baseApi.get('/statistics/teachers', year ? { year } : undefined),
    );
  }

  /** The same headcount as a spreadsheet, with headings in the language given. */
  async enrollmentSheet(year: string, locale: string): Promise<Blob> {
    const response = await this._baseApi.axiosInstance.get('/statistics/enrollment/export', {
      params: { year, locale },
      responseType: 'blob',
    });
    return response.data as Blob;
  }

  /** The school fees as a spreadsheet, with headings in the language given. */
  async feesSheet(year: string, locale: string, currencyId?: string): Promise<Blob> {
    const response = await this._baseApi.axiosInstance.get('/statistics/fees/export', {
      params: { year, locale, ...(currencyId && { currencyId }) },
      responseType: 'blob',
    });
    return response.data as Blob;
  }

  /** The teachers as a spreadsheet, with headings in the language given. */
  async teachersSheet(year: string, locale: string): Promise<Blob> {
    const response = await this._baseApi.axiosInstance.get('/statistics/teachers/export', {
      params: { year, locale },
      responseType: 'blob',
    });
    return response.data as Blob;
  }

  /** The attendance as a spreadsheet, with headings in the language given. */
  async attendanceSheet(year: string, locale: string): Promise<Blob> {
    const response = await this._baseApi.axiosInstance.get('/statistics/attendance/export', {
      params: { year, locale },
      responseType: 'blob',
    });
    return response.data as Blob;
  }

  /** The results as a spreadsheet, with headings in the language given. */
  async resultsSheet(year: string, locale: string): Promise<Blob> {
    const response = await this._baseApi.axiosInstance.get('/statistics/results/export', {
      params: { year, locale },
      responseType: 'blob',
    });
    return response.data as Blob;
  }
}

export const statisticsApi = new StatisticsApi();
