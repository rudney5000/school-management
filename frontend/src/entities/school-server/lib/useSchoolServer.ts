import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { schoolServerApi } from '@entities/school-server/api/school-server.api';
import type { ActivationCode, SchoolServerStatus } from '@entities/school-server/model/types';

const key = (subSchoolId?: string) => ['school-server', subSchoolId] as const;

async function unwrap<T>(request: Promise<{ IsSuccess: boolean; result: unknown }>): Promise<T> {
  const response = await request;
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

export function useSchoolServer(subSchoolId?: string) {
  return useQuery<SchoolServerStatus>({
    queryKey: key(subSchoolId),
    queryFn: () => unwrap(schoolServerApi.status(subSchoolId)),
  });
}

export function useGenerateActivationCode(subSchoolId?: string) {
  const queryClient = useQueryClient();
  return useMutation<ActivationCode, Error>({
    mutationFn: () => unwrap(schoolServerApi.generateCode(subSchoolId)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key(subSchoolId) }),
  });
}

export function useRevokeSchoolServer(subSchoolId?: string) {
  const queryClient = useQueryClient();
  return useMutation<void, Error>({
    mutationFn: () => unwrap(schoolServerApi.revoke(subSchoolId)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key(subSchoolId) }),
  });
}
