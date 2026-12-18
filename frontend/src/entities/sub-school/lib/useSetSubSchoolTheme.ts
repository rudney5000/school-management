import { useMutation, useQueryClient } from '@tanstack/react-query';
import { subSchoolApi } from '@entities/sub-school/api/sub-school.api';
import type { CommonError } from '@shared/helperClass/CommonError';
import type { SubSchool } from '@entities/sub-school/model/types';

/** Sets the colour of a campus (`#rrggbb`), or clears it with null. */
export const useSetSubSchoolTheme = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, color }: { id: string; color: string | null }): Promise<SubSchool> => {
      const response = await subSchoolApi.setTheme(id, color);
      if (!response.IsSuccess) throw new Error((response.result as CommonError).Message);
      return response.result as SubSchool;
    },
    onSuccess: () => {
      // The page recolours itself from the campus it reads.
      queryClient.invalidateQueries({ queryKey: ['subSchool'] });
      queryClient.invalidateQueries({ queryKey: ['subSchools'] });
    },
  });
};
