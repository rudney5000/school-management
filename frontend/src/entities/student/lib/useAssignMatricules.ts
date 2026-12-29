import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { handleApiError } from '@shared/lib';
import { studentApi } from '@entities/student';

/** Gives a matricule to the students of a campus that have none, then reads the students again. */
export const useAssignMatricules = () => {
  const queryClient = useQueryClient();

  return useMutation<{ assigned: number }, Error, string>({
    mutationFn: async (subSchoolId) => {
      const response = await studentApi.assignMatricules(subSchoolId);
      if (!response.IsSuccess) throw new Error((response.result as CommonError).Message);
      return response.result as { assigned: number };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['students'] });
    },
    onError: handleApiError,
  });
};
