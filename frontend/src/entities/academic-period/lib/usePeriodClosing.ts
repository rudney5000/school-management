import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { academicPeriodApi } from '@entities/academic-period/api/academic-period.api';
import type { PeriodEvent } from '@entities/academic-period/model/closing';

function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

export const usePeriodEvents = (subSchoolId: string | undefined, enabled = true) =>
  useQuery<PeriodEvent[], Error>({
    queryKey: ['academic-period', 'events', subSchoolId],
    enabled: enabled && !!subSchoolId,
    queryFn: async () => unwrap(await academicPeriodApi.events(subSchoolId!)),
  });

/** Closing and reopening: refreshed after, and after a refusal too, as it may have changed meanwhile. */
function usePeriodMutation<T>(action: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation<unknown, Error, T>({
    mutationFn: action,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['academic-period'] }),
  });
}

export const useClosePeriod = (subSchoolId: string) =>
  usePeriodMutation(async (input: { id: string; reason?: string }) =>
    unwrap(await academicPeriodApi.close(input.id, subSchoolId, input.reason)),
  );

export const useReopenPeriod = (subSchoolId: string) =>
  usePeriodMutation(async (input: { id: string; reason: string }) =>
    unwrap(await academicPeriodApi.reopen(input.id, subSchoolId, input.reason)),
  );
