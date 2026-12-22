import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { handleApiError } from '@shared/lib';
import { studentApi, type ImportReport, type ImportStudentsDto } from '@entities/student';

/** Reads a list of students: the students are read again once some were created. */
export const useImportStudents = () => {
  const queryClient = useQueryClient();

  return useMutation<ImportReport, Error, ImportStudentsDto>({
    mutationFn: async (dto) => {
      const response = await studentApi.importList(dto);
      if (!response.IsSuccess) throw new Error((response.result as CommonError).Message);
      return response.result as ImportReport;
    },
    onSuccess: (report, dto) => {
      if (!dto.dryRun && report.imported > 0) {
        queryClient.invalidateQueries({ queryKey: ['students'] });
        queryClient.invalidateQueries({ queryKey: ['classes'] });
      }
    },
    onError: handleApiError,
  });
};
