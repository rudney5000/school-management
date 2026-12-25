import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { handleApiError } from '@shared/lib';
import type { CommonError } from '@shared/helperClass/CommonError';
import { payrollApi } from '@entities/payroll/api/payroll.api';
import type {
  PayPayrollDto,
  Payroll,
  PayrollLine,
  UpdatePayrollDto,
} from '@entities/payroll/model/types';

/** The answer of a call, or the error as a message a person can read. */
function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

const keys = {
  all: ['payroll'] as const,
  month: (month?: string, currencyId?: string) => ['payroll', month, currencyId ?? null] as const,
};

/** The pay of a month: its lines and what they add up to. */
export const usePayroll = (month?: string, currencyId?: string) =>
  useQuery<Payroll, Error>({
    queryKey: keys.month(month, currencyId),
    enabled: !!month,
    queryFn: async () => unwrap(await payrollApi.month(month!, currencyId)),
  });

/** Every change of a line moves the totals, and a payment the cash too: all is read again. */
function usePayrollMutation<TInput, TOutput>(run: (input: TInput) => Promise<TOutput>) {
  const queryClient = useQueryClient();
  return useMutation<TOutput, Error, TInput>({
    mutationFn: run,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.all });
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
    },
    onError: handleApiError,
  });
}

export const useOpenMonth = () =>
  usePayrollMutation(async (month: string) =>
    unwrap<{ created: number }>(await payrollApi.open(month)),
  );

export const useUpdateLine = () =>
  usePayrollMutation(async ({ id, dto }: { id: string; dto: UpdatePayrollDto }) =>
    unwrap<PayrollLine>(await payrollApi.update(id, dto)),
  );

export const usePayLine = () =>
  usePayrollMutation(async ({ id, dto }: { id: string; dto: PayPayrollDto }) =>
    unwrap<PayrollLine>(await payrollApi.pay(id, dto)),
  );

export const useCancelLine = () =>
  usePayrollMutation(async ({ id, reason }: { id: string; reason: string }) =>
    unwrap<PayrollLine>(await payrollApi.cancel(id, reason)),
  );
