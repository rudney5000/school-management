import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { changeRequestApi } from '@entities/change-request/api/change-request.api';
import type {
  ChangeRequest,
  ChangeRequestContext,
  ChangeTarget,
  ChangeTargetName,
  CreateChangeRequestDto,
  DecideChangeRequestDto,
} from '@entities/change-request/model/types';

const KEY = 'change-request';

function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

export const useChangeRequestContext = (subSchoolId: string | undefined, enabled = true) =>
  useQuery<ChangeRequestContext, Error>({
    queryKey: [KEY, 'context', subSchoolId],
    enabled: enabled && !!subSchoolId,
    queryFn: async () => unwrap(await changeRequestApi.context(subSchoolId!)),
  });

/**
 * Refreshed on its own: on a school's server requests arrive with the sync, and
 * in the cloud the school's decisions do.
 */
export const useChangeRequests = (subSchoolId: string | undefined) =>
  useQuery<ChangeRequest[], Error>({
    queryKey: [KEY, 'list', subSchoolId],
    enabled: !!subSchoolId,
    staleTime: 0,
    refetchInterval: 30_000,
    queryFn: async () => unwrap(await changeRequestApi.list(subSchoolId!)),
  });

export const useChangeTargets = (
  subSchoolId: string | undefined,
  tableName: ChangeTargetName,
  studentId: string,
) =>
  useQuery<ChangeTarget[], Error>({
    queryKey: [KEY, 'targets', subSchoolId, tableName, studentId],
    enabled: !!subSchoolId && !!studentId,
    staleTime: 0,
    queryFn: async () => unwrap(await changeRequestApi.targets(subSchoolId!, tableName, studentId)),
  });

/** Errors are shown by the query client's global handler. */
function useChangeMutation<T>(action: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation<unknown, Error, T>({
    mutationFn: action,
    // After a refusal too: the record may have changed meanwhile.
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export const useCreateChangeRequest = (subSchoolId: string) =>
  useChangeMutation(async (dto: CreateChangeRequestDto) =>
    unwrap(await changeRequestApi.create(subSchoolId, dto)),
  );

export const useDecideChangeRequest = (subSchoolId: string) =>
  useChangeMutation(async ({ id, ...dto }: DecideChangeRequestDto & { id: string }) =>
    unwrap(await changeRequestApi.decide(subSchoolId, id, dto)),
  );
