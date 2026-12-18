import { useMutation, useQueryClient } from '@tanstack/react-query';
import { subSchoolApi } from '@entities/sub-school/api/sub-school.api';
import type { CommonError } from '@shared/helperClass/CommonError';
import type { SubSchool } from '@entities/sub-school/model/types';

function useLogoMutation<T>(run: (variables: T) => ReturnType<typeof subSchoolApi.removeLogo>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (variables: T): Promise<SubSchool> => {
      const response = await run(variables);
      if (!response.IsSuccess) throw new Error((response.result as CommonError).Message);
      return response.result as SubSchool;
    },
    onSuccess: () => {
      // Everything that shows the campus shows its new logo.
      queryClient.invalidateQueries({ queryKey: ['subSchool'] });
      queryClient.invalidateQueries({ queryKey: ['subSchools'] });
    },
  });
}

/** Sends the picture of a campus's logo: the server reduces it and keeps it as a PNG. */
export const useSetSubSchoolLogo = () =>
  useLogoMutation(({ id, picture }: { id: string; picture: Blob }) =>
    subSchoolApi.setLogo(id, picture),
  );

export const useRemoveSubSchoolLogo = () =>
  useLogoMutation((id: string) => subSchoolApi.removeLogo(id));
