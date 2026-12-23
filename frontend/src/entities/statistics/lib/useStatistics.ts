import { useMutation, useQuery } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { statisticsApi } from '@entities/statistics/api/statistics.api';
import type { AttendanceStatistics, EnrollmentStatistics } from '@entities/statistics/model/types';

export const statisticsKeys = {
  enrollment: (year?: string) => ['statistics', 'enrollment', year ?? null] as const,
  attendance: (year?: string) => ['statistics', 'attendance', year ?? null] as const,
};

/** The headcount of the campus for a school year; the current one when none is given. */
export const useEnrollmentStatistics = (year?: string) =>
  useQuery<EnrollmentStatistics, Error>({
    queryKey: statisticsKeys.enrollment(year),
    queryFn: async () => {
      const response = await statisticsApi.enrollment(year);
      if (response.IsSuccess) return response.result as EnrollmentStatistics;
      throw new Error((response.result as CommonError).Message);
    },
  });

/** The attendance of the students of the campus over a school year. */
export const useAttendanceStatistics = (year?: string) =>
  useQuery<AttendanceStatistics, Error>({
    queryKey: statisticsKeys.attendance(year),
    queryFn: async () => {
      const response = await statisticsApi.attendance(year);
      if (response.IsSuccess) return response.result as AttendanceStatistics;
      throw new Error((response.result as CommonError).Message);
    },
  });

/** Downloads the headcount of a school year as a spreadsheet. */
export const useDownloadEnrollmentSheet = () =>
  useMutation<void, Error, { year: string; locale: string }>({
    mutationFn: async ({ year, locale }) => {
      const url = URL.createObjectURL(await statisticsApi.enrollmentSheet(year, locale));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `effectifs-${year}.xlsx`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
