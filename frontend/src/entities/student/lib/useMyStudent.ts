import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { handleApiError } from '@shared/lib';
import type { CommonError } from '@shared/helperClass/CommonError';
import { studentApi, type Student } from '@entities/student';

/** The signed-in student's own record. */
export const useMyStudent = (subSchoolId?: string) => {
  const query = useQuery<Student, Error>({
    queryKey: ['my-student', subSchoolId],
    enabled: !!subSchoolId,
    queryFn: async (): Promise<Student> => {
      const response = await studentApi.getMe(subSchoolId!);
      if (!response.IsSuccess) {
        const apiError = response.result as CommonError;
        throw new Error(apiError.Message);
      }
      return response.result as Student;
    },
  });

  useEffect(() => {
    if (query.isError && query.error && !query.data) {
      handleApiError(query.error);
    }
  }, [query.isError, query.error]);

  return query;
};
