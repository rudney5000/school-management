import { useMutation, useQuery } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { statisticsApi } from '@entities/statistics/api/statistics.api';
import type {
  AttendanceStatistics,
  EnrollmentStatistics,
  FeeStatistics,
  ResultStatistics,
  TeacherStatistics,
} from '@entities/statistics/model/types';

export const statisticsKeys = {
  enrollment: (year?: string) => ['statistics', 'enrollment', year ?? null] as const,
  attendance: (year?: string) => ['statistics', 'attendance', year ?? null] as const,
  results: (year?: string) => ['statistics', 'results', year ?? null] as const,
  fees: (year?: string, currencyId?: string) =>
    ['statistics', 'fees', year ?? null, currencyId ?? null] as const,
  teachers: (year?: string) => ['statistics', 'teachers', year ?? null] as const,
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

/** How each class did over a school year. */
export const useResultStatistics = (year?: string) =>
  useQuery<ResultStatistics, Error>({
    queryKey: statisticsKeys.results(year),
    queryFn: async () => {
      const response = await statisticsApi.results(year);
      if (response.IsSuccess) return response.result as ResultStatistics;
      throw new Error((response.result as CommonError).Message);
    },
  });

/** What the classes owe in school fees over a school year, and what was received. */
export const useFeeStatistics = (year?: string, currencyId?: string) =>
  useQuery<FeeStatistics, Error>({
    queryKey: statisticsKeys.fees(year, currencyId),
    queryFn: async () => {
      const response = await statisticsApi.fees(year, currencyId);
      if (response.IsSuccess) return response.result as FeeStatistics;
      throw new Error((response.result as CommonError).Message);
    },
  });

/** The teachers of the campus, with their attendance over a school year. */
export const useTeacherStatistics = (year?: string) =>
  useQuery<TeacherStatistics, Error>({
    queryKey: statisticsKeys.teachers(year),
    queryFn: async () => {
      const response = await statisticsApi.teachers(year);
      if (response.IsSuccess) return response.result as TeacherStatistics;
      throw new Error((response.result as CommonError).Message);
    },
  });

/** Hands a file to the browser to save. */
const saveFile = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** Downloads the headcount of a school year as a spreadsheet. */
export const useDownloadEnrollmentSheet = () =>
  useMutation<void, Error, { year: string; locale: string }>({
    mutationFn: async ({ year, locale }) =>
      saveFile(await statisticsApi.enrollmentSheet(year, locale), `effectifs-${year}.xlsx`),
  });

/** Downloads the attendance of a school year as a spreadsheet. */
export const useDownloadAttendanceSheet = () =>
  useMutation<void, Error, { year: string; locale: string }>({
    mutationFn: async ({ year, locale }) =>
      saveFile(await statisticsApi.attendanceSheet(year, locale), `presences-${year}.xlsx`),
  });

/** Downloads the results of a school year as a spreadsheet. */
export const useDownloadResultSheet = () =>
  useMutation<void, Error, { year: string; locale: string }>({
    mutationFn: async ({ year, locale }) =>
      saveFile(await statisticsApi.resultsSheet(year, locale), `resultats-${year}.xlsx`),
  });

/** Downloads the teachers, with their attendance over a school year, as a spreadsheet. */
export const useDownloadTeachersSheet = () =>
  useMutation<void, Error, { year: string; locale: string }>({
    mutationFn: async ({ year, locale }) =>
      saveFile(await statisticsApi.teachersSheet(year, locale), `enseignants-${year}.xlsx`),
  });

/** Downloads what the classes owe and paid in school fees over a school year as a spreadsheet. */
export const useDownloadFeesSheet = () =>
  useMutation<void, Error, { year: string; locale: string; currencyId?: string }>({
    mutationFn: async ({ year, locale, currencyId }) =>
      saveFile(await statisticsApi.feesSheet(year, locale, currencyId), `frais-${year}.xlsx`),
  });
