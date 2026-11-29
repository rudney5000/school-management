import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { gradingApi } from '@entities/grading/api/grading.api';
import type { GradingOverview, GradingScale, GradingScope } from '@entities/grading/model/types';

const key = (subSchoolId: string | undefined) => ['grading', subSchoolId] as const;

function unwrap<T = GradingOverview>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

/** The scale the results of this school follow. */
export const useGradingScale = (subSchoolId: string | undefined) =>
  useQuery<GradingScale, Error>({
    queryKey: ['grading-scale', subSchoolId],
    enabled: !!subSchoolId,
    queryFn: async () => unwrap<GradingScale>(await gradingApi.scale(subSchoolId!)),
  });

export const useGrading = (subSchoolId: string | undefined) =>
  useQuery<GradingOverview, Error>({
    queryKey: key(subSchoolId),
    enabled: !!subSchoolId,
    queryFn: async () => unwrap(await gradingApi.overview(subSchoolId!)),
  });

export const useSaveGrading = (subSchoolId: string | undefined) => {
  const queryClient = useQueryClient();
  return useMutation<
    GradingOverview,
    Error,
    { scope: GradingScope; settings: GradingScale | null }
  >({
    mutationFn: async ({ scope, settings }) =>
      unwrap(await gradingApi.save(subSchoolId!, scope, settings)),
    onSuccess: (overview) => {
      queryClient.setQueryData(key(subSchoolId), overview);
      // A group scale also changes what other schools follow.
      return queryClient.invalidateQueries({ queryKey: ['grading-scale'] });
    },
  });
};
