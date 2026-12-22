import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { handleApiError } from '@shared/lib';
import { councilApi } from '@entities/council/api/council.api';
import type { CouncilDecision, SetDecisionDto } from '@entities/council/model/types';

/** The answer of a call, or the error as a message a person can read. */
function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

const keys = {
  all: ['council'] as const,
  ofClass: (periodId?: string, classId?: string) => ['council', periodId, classId] as const,
};

/** The decisions of a class for a term; nothing is asked while no term is chosen. */
export const useCouncilDecisions = (periodId?: string, classId?: string, enabled = true) =>
  useQuery<CouncilDecision[], Error>({
    queryKey: keys.ofClass(periodId, classId),
    enabled: !!periodId && !!classId && enabled,
    queryFn: async () => unwrap(await councilApi.ofClass(periodId!, classId!)),
  });

export const useSetDecision = (periodId?: string) => {
  const queryClient = useQueryClient();
  return useMutation<CouncilDecision | null, Error, { studentId: string; dto: SetDecisionDto }>({
    mutationFn: async ({ studentId, dto }) =>
      unwrap(await councilApi.set(periodId!, studentId, dto)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
    onError: handleApiError,
  });
};

export const useFillDecision = (periodId?: string, classId?: string) => {
  const queryClient = useQueryClient();
  return useMutation<{ filled: number }, Error, string>({
    mutationFn: async (decision) => unwrap(await councilApi.fill(periodId!, classId!, decision)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
    onError: handleApiError,
  });
};
