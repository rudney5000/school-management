import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { schoolSignupApi } from '@entities/school-signup/api/school-signup.api';
import type {
  AcceptedSignup,
  AcceptSignupInput,
  AccessCode,
  SignupDetail,
  SignupRequest,
  SignupStatus,
} from '@entities/school-signup/model/types';

const KEY = 'school-signup-review';

function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

/** The requests of one status, newest first (the platform's, super_admin only). */
export const useSignupRequests = (status: SignupStatus) =>
  useQuery<SignupRequest[], Error>({
    queryKey: [KEY, 'list', status],
    staleTime: 0,
    refetchInterval: 60_000,
    queryFn: async () => unwrap(await schoolSignupApi.list(status)),
  });

/** For a badge: how many requests wait for a decision. */
export const usePendingSignupCount = () =>
  useQuery<{ pending: number }, Error>({
    queryKey: [KEY, 'count'],
    staleTime: 0,
    refetchInterval: 60_000,
    queryFn: async () => unwrap(await schoolSignupApi.pendingCount()),
  });

/** One request with its checks; asked again each time it is opened. */
export const useSignupDetail = (id: string | null) =>
  useQuery<SignupDetail, Error>({
    queryKey: [KEY, 'detail', id],
    enabled: !!id,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => unwrap(await schoolSignupApi.get(id!)),
  });

/** After a decision, even a refused one: the request may have been decided meanwhile. */
function useDecision<T, V>(action: (input: V) => Promise<{ IsSuccess: boolean; result: unknown }>) {
  const queryClient = useQueryClient();
  return useMutation<T, Error, V>({
    mutationFn: async (input) => unwrap<T>(await action(input)),
    // Nothing of the answer stays in the cache: it may hold an access code.
    gcTime: 0,
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export const useAcceptSignup = () =>
  useDecision<AcceptedSignup, { id: string; input: AcceptSignupInput }>(({ id, input }) =>
    schoolSignupApi.accept(id, input),
  );

export const useRejectSignup = () =>
  useDecision<{ rejected: true }, { id: string; reason: string }>(({ id, reason }) =>
    schoolSignupApi.reject(id, reason),
  );

export const useRenewAccessCode = () =>
  useDecision<AccessCode, string>((id) => schoolSignupApi.renewAccessCode(id));
