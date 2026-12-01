import { useMutation, useQuery } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { examApi } from '@entities/exams/api/exam.api';
import type { ExamRoster, SheetReading } from '@entities/exams/model/sheet';

function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

/** The class of an exam in the order of its sheet. Fresh each time: the class may have changed. */
export const useExamRoster = (examId: string | undefined, subSchoolId: string | undefined) =>
  useQuery<ExamRoster, Error>({
    queryKey: ['exam-roster', examId, subSchoolId],
    enabled: !!examId,
    staleTime: 0,
    retry: false,
    queryFn: async () => unwrap(await examApi.roster(examId!, subSchoolId)),
  });

/** Reads what was typed from a filled sheet; writes nothing. */
export const useReadSheet = (examId: string) =>
  useMutation<SheetReading, Error, { code: string; text: string }>({
    mutationFn: async ({ code, text }) => unwrap(await examApi.readSheet(examId, code, text)),
  });

/** Downloads the sheet to print. */
export async function downloadExamSheet(examId: string, locale: string, filename: string) {
  const blob = await examApi.downloadSheet(examId, locale);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
