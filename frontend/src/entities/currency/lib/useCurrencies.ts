import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { currencyApi } from '@entities/currency/api/currency.api';
import type {
  CreateCurrencyInput,
  Currency,
  UpdateCurrencyInput,
} from '@entities/currency/model/types';

const KEY = 'currencies';

function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

/** The currencies a school can bill in; with `all`, the platform's view with the ones turned off. */
export const useCurrencies = (all = false) =>
  useQuery<Currency[], Error>({
    queryKey: [KEY, all],
    queryFn: async () => unwrap(await currencyApi.list(all)),
  });

function useChange<V, T>(action: (input: V) => Promise<{ IsSuccess: boolean; result: unknown }>) {
  const queryClient = useQueryClient();
  return useMutation<T, Error, V>({
    mutationFn: async (input) => unwrap<T>(await action(input)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export const useCreateCurrency = () =>
  useChange<CreateCurrencyInput, Currency>((input) => currencyApi.create(input));

export const useUpdateCurrency = () =>
  useChange<{ id: string; input: UpdateCurrencyInput }, Currency>(({ id, input }) =>
    currencyApi.update(id, input),
  );

export const useRemoveCurrency = () => useChange<string, void>((id) => currencyApi.remove(id));
