import { useQuery } from '@tanstack/react-query';
import { attendanceSummaryApi } from '@entities/attendances/api/attendanceSummaryApi';
import type {
  AttendanceSummary,
  AttendanceSummaryQueryDto,
} from '@entities/attendances/model/summary';
import type { CommonError } from '@shared/helperClass/CommonError';

export const useAttendanceSummary = (params: AttendanceSummaryQueryDto) =>
  useQuery<AttendanceSummary, Error>({
    queryKey: ['attendance-summary', params],
    enabled: !!params.subSchoolId,
    queryFn: async () => {
      const response = await attendanceSummaryApi.get(params);
      if (!response.IsSuccess) throw new Error((response.result as CommonError).Message);
      return response.result as AttendanceSummary;
    },
  });
