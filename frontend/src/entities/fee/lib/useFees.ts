import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { handleApiError } from '@shared/lib';
import type { CommonError } from '@shared/helperClass/CommonError';
import { feeApi } from '@entities/fee/api/fee.api';
import type {
  AddFeeItemDto,
  ClassFees,
  CollectedPayment,
  CollectPaymentDto,
  StudentAccount,
  StudentHit,
} from '@entities/fee/model/types';

/** The answer of a call, or the error as a message a person can read. */
function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

const keys = {
  all: ['fees'] as const,
  classFees: (classId?: string, month?: string) =>
    ['fees', 'class', classId, month ?? null] as const,
  search: (query: string) => ['fees', 'search', query] as const,
  account: (studentId?: string) => ['fees', 'student', studentId] as const,
};

/** A class and what each student owes; for one month when `month` is given, else for the year. */
export const useClassFees = (classId?: string, month?: string, enabled = true) =>
  useQuery<ClassFees, Error>({
    queryKey: keys.classFees(classId, month),
    enabled: !!classId && enabled,
    queryFn: async () => unwrap(await feeApi.classFees(classId!, month)),
  });

/** Students of the campus whose name starts like what was typed; nothing under two letters. */
export const useStudentSearch = (query: string) =>
  useQuery<StudentHit[], Error>({
    queryKey: keys.search(query),
    enabled: query.trim().length >= 2,
    queryFn: async () => unwrap(await feeApi.searchStudents(query.trim())),
    staleTime: 15_000,
  });

export const useStudentAccount = (studentId?: string) =>
  useQuery<StudentAccount, Error>({
    queryKey: keys.account(studentId),
    enabled: !!studentId,
    queryFn: async () => unwrap(await feeApi.account(studentId!)),
  });

/** Every mutation here changes what someone owes: the balances are read again. */
function useFeeMutation<TInput, TOutput>(run: (input: TInput) => Promise<TOutput>) {
  const queryClient = useQueryClient();
  return useMutation<TOutput, Error, TInput>({
    mutationFn: run,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
    onError: handleApiError,
  });
}

export const useAddFeeItem = (classId: string) =>
  useFeeMutation(async (dto: AddFeeItemDto) => unwrap(await feeApi.addItem(classId, dto)));

export const useRemoveFeeItem = () =>
  useFeeMutation(async (itemId: string) => unwrap<void>(await feeApi.removeItem(itemId)));

export const useCollectPayment = () =>
  useFeeMutation(async ({ studentId, dto }: { studentId: string; dto: CollectPaymentDto }) =>
    unwrap<CollectedPayment>(await feeApi.collect(studentId, dto)),
  );

export const useCancelPayment = () =>
  useFeeMutation(async (paymentId: string) => unwrap<void>(await feeApi.cancelPayment(paymentId)));
