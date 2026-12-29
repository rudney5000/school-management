import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { handleApiError } from '@shared/lib';
import type { CommonError } from '@shared/helperClass/CommonError';
import { staffAccountApi } from '@entities/staff-account/api/staff-account.api';
import type {
  CreateStaffAccountDto,
  HandoverCode,
  StaffMember,
  StaffRole,
} from '@entities/staff-account/model/types';

/** The answer of a call, or the error as a message a person can read. */
function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

const keys = { all: ['staff-accounts'] as const };

/** The staff of the campus, each with their account if they have one. */
export const useStaffAccounts = () =>
  useQuery<StaffMember[], Error>({
    queryKey: keys.all,
    queryFn: async () => unwrap(await staffAccountApi.list()),
  });

function useAccountMutation<TInput, TOutput>(run: (input: TInput) => Promise<TOutput>) {
  const queryClient = useQueryClient();
  return useMutation<TOutput, Error, TInput>({
    mutationFn: run,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
    onError: handleApiError,
  });
}

/** Opens an account: the answer carries the code to hand over, which is shown once. */
export const useCreateStaffAccount = () =>
  useAccountMutation(async (dto: CreateStaffAccountDto) =>
    unwrap<{ member: StaffMember } & HandoverCode>(await staffAccountApi.create(dto)),
  );

export const useNewStaffCode = () =>
  useAccountMutation(async (userId: string) =>
    unwrap<HandoverCode>(await staffAccountApi.newCode(userId)),
  );

export const useChangeStaffRole = () =>
  useAccountMutation(async ({ userId, role }: { userId: string; role: StaffRole }) =>
    unwrap<undefined>(await staffAccountApi.changeRole(userId, role)),
  );

export const useSetStaffActive = () =>
  useAccountMutation(async ({ userId, active }: { userId: string; active: boolean }) =>
    unwrap<undefined>(await staffAccountApi.setActive(userId, active)),
  );
