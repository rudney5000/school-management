import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { handleApiError } from '@shared/lib';
import type { CommonError } from '@shared/helperClass/CommonError';
import { cashApi } from '@entities/cash/api/cash.api';
import type { CreateExpenseDto, Expense, Journal } from '@entities/cash/model/types';

/** The answer of a call, or the error as a message a person can read. */
function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

const keys = {
  all: ['cash'] as const,
  journal: (from?: string, to?: string) => ['cash', 'journal', from, to] as const,
  expenses: (from?: string, to?: string) => ['cash', 'expenses', from, to] as const,
};

/** The journal of a period; nothing is asked while the period is not a valid one. */
export const useJournal = (from?: string, to?: string) =>
  useQuery<Journal, Error>({
    queryKey: keys.journal(from, to),
    enabled: !!from && !!to,
    queryFn: async () => unwrap(await cashApi.journal(from!, to!)),
  });

export const useExpenses = (from?: string, to?: string) =>
  useQuery<Expense[], Error>({
    queryKey: keys.expenses(from, to),
    enabled: !!from && !!to,
    queryFn: async () => unwrap(await cashApi.expenses(from!, to!)),
  });

/** Every change of an expense changes the journal: both are read again. */
function useCashMutation<TInput, TOutput>(run: (input: TInput) => Promise<TOutput>) {
  const queryClient = useQueryClient();
  return useMutation<TOutput, Error, TInput>({
    mutationFn: run,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
    onError: handleApiError,
  });
}

export const useCreateExpense = () =>
  useCashMutation(async (dto: CreateExpenseDto) =>
    unwrap<Expense>(await cashApi.createExpense(dto)),
  );

export const useVoidExpense = () =>
  useCashMutation(async ({ id, reason }: { id: string; reason: string }) =>
    unwrap<Expense>(await cashApi.voidExpense(id, reason)),
  );

/** Hands a file to the browser to save. */
const saveFile = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** Downloads the journal and the expenses of a period as a spreadsheet. */
export const useDownloadJournalSheet = () =>
  useMutation<void, Error, { from: string; to: string; locale: string }>({
    mutationFn: async ({ from, to, locale }) =>
      saveFile(await cashApi.journalSheet(from, to, locale), `caisse-${from}_${to}.xlsx`),
  });
