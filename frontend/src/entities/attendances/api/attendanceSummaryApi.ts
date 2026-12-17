import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type {
  AttendanceSummary,
  AttendanceSummaryQueryDto,
} from '@entities/attendances/model/summary';

export class AttendanceSummaryApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  get(params: AttendanceSummaryQueryDto) {
    return this.handleRequest<AttendanceSummary>(
      this._baseApi.get('/attendances/summary', params),
      (raw) => raw as AttendanceSummary,
    );
  }
}

export const attendanceSummaryApi = new AttendanceSummaryApi();
